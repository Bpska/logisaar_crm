import { randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { EmailProvider } from '../email/email-provider';
import { PASSWORD_RESET_TTL_MS } from './auth.constants';
import type { ForgotPasswordDto, ResetPasswordDto } from './dto/auth.dto';
import { SessionsService } from './sessions.service';
import { hashToken } from './token-hash';

export const FORGOT_PASSWORD_MESSAGE = 'If an account exists for that email, a password reset link has been sent.';

/** Pure: reset link for the web app. */
export function resetLink(webUrl: string, token: string): string {
  return `${webUrl.replace(/\/+$/, '')}/reset-password?token=${encodeURIComponent(token)}`;
}

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailProvider,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  /** Always resolves with the same generic message (no account enumeration). */
  async forgot(dto: ForgotPasswordDto, ip?: string | null): Promise<{ message: string }> {
    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        deletedAt: null,
        status: 'active',
        organization: { deletedAt: null, ...(dto.organizationSlug ? { slug: dto.organizationSlug } : {}) },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, organizationId: true, email: true, name: true },
    });
    if (!user) return { message: FORGOT_PASSWORD_MESSAGE };

    const token = randomBytes(32).toString('base64url');
    await this.prisma.passwordResetToken.create({
      data: { organizationId: user.organizationId, userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS), requestedIp: ip ?? null },
    });
    const link = resetLink(this.webUrl(), token);
    try {
      await this.email.send({
        from: this.config.get<string>('MAIL_FROM') ?? this.config.get<string>('SMTP_FROM') ?? 'Logisaar CRM <no-reply@logisaar.in>',
        to: user.email,
        subject: 'Reset your Logisaar CRM password',
        html: `<p>Hi ${escapeHtml(user.name)},</p><p>Use the link below to choose a new password. It expires in 60 minutes and can be used once.</p><p><a href="${link}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
        text: `Reset your password (valid 60 minutes): ${link}`,
      });
    } catch (e) {
      this.logger.error(`Password reset email to user ${user.id} failed: ${(e as Error).message}`);
    }
    await this.audit.record({ actor: { id: user.id, organizationId: user.organizationId }, action: 'password_reset.request', entityType: 'user', entityId: user.id });
    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  /** Sets the new password, consumes the token and revokes every session of the user. */
  async reset(dto: ResetPasswordDto): Promise<{ message: string }> {
    const tokenHash = hashToken(dto.token);
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash }, select: { id: true, userId: true, organizationId: true, usedAt: true, expiresAt: true } });
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException({ message: 'This reset link is invalid or has expired', details: { field: 'token' } });
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);
    const consumed = await this.prisma.$transaction(async (db) => {
      const { count } = await db.passwordResetToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
      if (count === 0) return false;
      await db.user.update({ where: { id: row.userId }, data: { passwordHash, passwordChangedAt: new Date() } });
      // Any other outstanding reset links die with this one.
      await db.passwordResetToken.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } });
      return true;
    });
    if (!consumed) throw new BadRequestException({ message: 'This reset link is invalid or has expired', details: { field: 'token' } });
    await this.sessions.revokeAll(row.userId, row.organizationId, 'password_reset');
    await this.audit.record({ actor: { id: row.userId, organizationId: row.organizationId }, action: 'password_reset.complete', entityType: 'user', entityId: row.userId });
    return { message: 'Password updated. Please sign in with your new password.' };
  }

  private webUrl(): string {
    const explicit = this.config.get<string>('WEB_APP_URL');
    if (explicit) return explicit;
    const cors = (this.config.get<string>('CORS_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return cors[0] ?? 'http://localhost:5173';
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}
