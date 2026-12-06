import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthTokens, AuthUser, LoginResponse, LoginResult, TwoFactorChallenge } from '@logisaar/shared-types';
import bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RequestUser } from '../../common/types/request-user';
import type { Env } from '../../config/env.validation';
import type { ClientInfo, RefreshPrincipal, TwoFactorTokenPayload } from './auth.constants';
import { TWO_FACTOR_TOKEN_TTL_SECONDS } from './auth.constants';
import { toAuthUser } from './auth.mapper';
import type { LoginDto, VerifyTwoFactorDto } from './dto/auth.dto';
import { PrincipalService } from './principal.service';
import { SessionsService } from './sessions.service';
import { TwoFactorService } from './two-factor.service';

export { hashToken } from './token-hash';

/** Equalises response time for unknown emails (bcrypt cost 10). */
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser', 10);

/**
 * Sign-in flows. Password -> (optional TOTP step) -> session + rotating refresh token.
 * Session bookkeeping (rotation, reuse detection, revocation) lives in SessionsService.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly principals: PrincipalService,
    private readonly sessions: SessionsService,
    private readonly twoFactor: TwoFactorService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async login(dto: LoginDto, client: ClientInfo = {}): Promise<LoginResult> {
    // Email is unique per organization, not globally.
    const candidate = await this.prisma.user.findFirst({
      where: {
        email: { equals: dto.email, mode: 'insensitive' },
        deletedAt: null,
        status: 'active',
        organization: { deletedAt: null, ...(dto.organizationSlug ? { slug: dto.organizationSlug } : {}) },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, organizationId: true, passwordHash: true, twoFactorEnabled: true },
    });
    const ok = await bcrypt.compare(dto.password, candidate?.passwordHash ?? DUMMY_HASH);
    if (!candidate || !ok) throw new UnauthorizedException('Invalid email or password');

    if (candidate.twoFactorEnabled) {
      const payload: TwoFactorTokenPayload = { sub: candidate.id, org: candidate.organizationId, typ: '2fa' };
      const tempToken = await this.jwt.signAsync(payload, { secret: this.twoFactorSecret(), expiresIn: TWO_FACTOR_TOKEN_TTL_SECONDS });
      return { requires2fa: true, tempToken } satisfies TwoFactorChallenge;
    }
    return this.completeLogin(candidate.id, candidate.organizationId, client, 'login');
  }

  /** Second step: tempToken from /auth/login + TOTP (or backup) code -> real tokens. */
  async verifyTwoFactor(dto: VerifyTwoFactorDto, client: ClientInfo = {}): Promise<LoginResponse> {
    let payload: TwoFactorTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TwoFactorTokenPayload>(dto.tempToken, { secret: this.twoFactorSecret(), algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedException('Two-factor challenge expired; please sign in again');
    }
    if (payload.typ !== '2fa') throw new UnauthorizedException('Invalid token type');
    await this.twoFactor.assertCode(payload.sub, payload.org, dto.code);
    return this.completeLogin(payload.sub, payload.org, client, 'login_2fa');
  }

  refresh(principal: RefreshPrincipal): Promise<AuthTokens> {
    return this.sessions.refresh(principal);
  }

  async logout(user: RequestUser): Promise<void> {
    if (user.sessionId) await this.sessions.revoke(user, user.sessionId, 'logout').catch(() => undefined);
    else await this.prisma.user.update({ where: { id: user.id }, data: { refreshTokenHash: null } });
    await this.audit.record({ actor: user, action: 'logout', entityType: 'user', entityId: user.id });
  }

  me(user: RequestUser): AuthUser {
    return toAuthUser(user);
  }

  private async completeLogin(userId: string, organizationId: string, client: ClientInfo, action: string): Promise<LoginResponse> {
    const principal = await this.principals.load(userId, organizationId);
    if (!principal) throw new UnauthorizedException('Invalid email or password');
    const { sessionId, ...tokens } = await this.sessions.start(principal.id, principal.organizationId, client);
    await this.audit.record({ actor: principal, action, entityType: 'user', entityId: principal.id, after: { sessionId } });
    return { ...tokens, user: toAuthUser(principal) };
  }

  /** Distinct key material for 2FA challenge tokens so they can never pass as access tokens. */
  private twoFactorSecret(): string {
    return `${this.config.get('JWT_ACCESS_SECRET', { infer: true })}:2fa`;
  }
}
