import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { BackupCodesResponse, TwoFactorSetupResponse, TwoFactorStatus } from '@logisaar/shared-types';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { AuditService } from '../../common/audit/audit.service';
import type { EncryptedPayload } from '../../common/crypto/encryption.service';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RequestUser } from '../../common/types/request-user';
import { BACKUP_CODE_COUNT } from './auth.constants';
import { generateBackupCodes, generateTotpSecret, normalizeBackupCode, totpUri, verifyTotp } from './totp';

const AAD = 'user.totp';

/** TOTP 2FA lifecycle: setup (pending secret) -> enable (verified code, backup codes) -> disable. */
@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: EncryptionService,
    private readonly audit: AuditService,
  ) {}

  async status(user: RequestUser): Promise<TwoFactorStatus> {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoFactorEnabled: true, twoFactorEnabledAt: true } });
    const remaining = await this.prisma.userBackupCode.count({ where: { userId: user.id, usedAt: null, deletedAt: null } });
    return { enabled: row.twoFactorEnabled, enabledAt: row.twoFactorEnabledAt?.toISOString() ?? null, backupCodesRemaining: remaining };
  }

  /** Generates (or replaces) the pending secret. 409 when 2FA is already on. */
  async setup(user: RequestUser): Promise<TwoFactorSetupResponse> {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoFactorEnabled: true } });
    if (row.twoFactorEnabled) throw new ConflictException('Two-factor authentication is already enabled');
    const secret = generateTotpSecret();
    await this.prisma.user.update({ where: { id: user.id }, data: { twoFactorSecret: this.seal(secret, user.id) } });
    const otpauthUrl = totpUri(user.email, secret);
    return { secret, otpauthUrl, qrCodeDataUrl: await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 220 }) };
  }

  async enable(user: RequestUser, code: string): Promise<BackupCodesResponse> {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoFactorEnabled: true, twoFactorSecret: true } });
    if (row.twoFactorEnabled) throw new ConflictException('Two-factor authentication is already enabled');
    if (!row.twoFactorSecret) throw new BadRequestException('Call POST /auth/2fa/setup first');
    if (!verifyTotp(code, this.open(row.twoFactorSecret, user.id))) throw new BadRequestException({ message: 'Invalid verification code', details: { field: 'code' } });
    const backupCodes = await this.prisma.$transaction(async (db) => {
      await db.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true, twoFactorEnabledAt: new Date() } });
      return this.replaceBackupCodes(user, db);
    });
    await this.audit.record({ actor: user, action: 'two_factor.enable', entityType: 'user', entityId: user.id });
    return { backupCodes };
  }

  async disable(user: RequestUser, code: string): Promise<void> {
    if (!(await this.verifyForUser(user.id, user.organizationId, code))) {
      throw new BadRequestException({ message: 'Invalid verification code', details: { field: 'code' } });
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false, twoFactorEnabledAt: null, twoFactorSecret: null } }),
      this.prisma.userBackupCode.deleteMany({ where: { userId: user.id } }),
    ]);
    await this.audit.record({ actor: user, action: 'two_factor.disable', entityType: 'user', entityId: user.id });
  }

  async regenerateBackupCodes(user: RequestUser, code: string): Promise<BackupCodesResponse> {
    const row = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoFactorEnabled: true, twoFactorSecret: true } });
    if (!row.twoFactorEnabled || !row.twoFactorSecret || !verifyTotp(code, this.open(row.twoFactorSecret, user.id))) {
      throw new BadRequestException({ message: 'Invalid verification code', details: { field: 'code' } });
    }
    const backupCodes = await this.prisma.$transaction((db) => this.replaceBackupCodes(user, db));
    await this.audit.record({ actor: user, action: 'two_factor.backup_codes', entityType: 'user', entityId: user.id });
    return { backupCodes };
  }

  /**
   * Accepts a current TOTP code or an unused backup code (consumed atomically, one-time).
   * Returns false when 2FA is not enabled for the user.
   */
  async verifyForUser(userId: string, organizationId: string, code: string): Promise<boolean> {
    const row = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: { twoFactorEnabled: true, twoFactorSecret: true },
    });
    if (!row?.twoFactorEnabled || !row.twoFactorSecret) return false;
    if (verifyTotp(code, this.open(row.twoFactorSecret, userId))) return true;

    const normalized = normalizeBackupCode(code);
    if (normalized.length !== 10) return false;
    const codes = await this.prisma.userBackupCode.findMany({ where: { userId, usedAt: null, deletedAt: null }, select: { id: true, codeHash: true } });
    for (const c of codes) {
      if (await bcrypt.compare(normalized, c.codeHash)) {
        const { count } = await this.prisma.userBackupCode.updateMany({ where: { id: c.id, usedAt: null }, data: { usedAt: new Date() } });
        return count === 1;
      }
    }
    return false;
  }

  async assertCode(userId: string, organizationId: string, code: string): Promise<void> {
    if (!(await this.verifyForUser(userId, organizationId, code))) throw new UnauthorizedException('Invalid two-factor code');
  }

  private async replaceBackupCodes(user: RequestUser, db: Pick<PrismaService, 'userBackupCode'>): Promise<string[]> {
    const codes = generateBackupCodes(BACKUP_CODE_COUNT);
    const hashes = await Promise.all(codes.map((c) => bcrypt.hash(normalizeBackupCode(c), 10)));
    await db.userBackupCode.deleteMany({ where: { userId: user.id } });
    await db.userBackupCode.createMany({ data: hashes.map((codeHash) => ({ organizationId: user.organizationId, userId: user.id, codeHash })) });
    return codes;
  }

  private seal(secret: string, userId: string): string {
    return JSON.stringify(this.crypto.encrypt(secret, `${AAD}:${userId}`));
  }

  private open(sealed: string, userId: string): string {
    return this.crypto.decrypt(JSON.parse(sealed) as EncryptedPayload, `${AAD}:${userId}`);
  }
}
