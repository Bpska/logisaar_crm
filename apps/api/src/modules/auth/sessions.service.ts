import { randomUUID } from 'node:crypto';
import { Injectable, Logger, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { AuthTokens, SessionDto } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RequestUser } from '../../common/types/request-user';
import type { Env } from '../../config/env.validation';
import { durationToSeconds } from '../../config/env.validation';
import type { AccessTokenPayload, ClientInfo, RefreshPrincipal, RefreshTokenPayload } from './auth.constants';
import { hashToken, safeEqualHex } from './token-hash';
import { describeDevice } from './totp';

/**
 * Multi-device sessions (user_sessions). Each login creates a session; the refresh token carries
 * its id (`sid`) and rotates on every use (only the SHA-256 of the current one is stored).
 * Presenting a validly signed but rotated-out refresh token revokes that session (theft signal).
 * Access tokens carry `sid` too, so revoking a session cuts its access token off immediately.
 */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);
  readonly accessTtl: number;
  private readonly refreshTtl: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.accessTtl = durationToSeconds(config.get('JWT_ACCESS_TTL', { infer: true }));
    this.refreshTtl = durationToSeconds(config.get('JWT_REFRESH_TTL', { infer: true }));
  }

  /** New session + token pair (login, 2FA verify). */
  async start(userId: string, organizationId: string, client: ClientInfo = {}): Promise<AuthTokens & { sessionId: string }> {
    const jti = randomUUID();
    const sessionId = randomUUID();
    const tokens = await this.sign(userId, organizationId, sessionId, jti);
    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        organizationId,
        userId,
        jti,
        refreshTokenHash: hashToken(tokens.refreshToken),
        userAgent: client.userAgent?.slice(0, 500) ?? null,
        deviceLabel: describeDevice(client.userAgent),
        ip: client.ip ?? null,
        expiresAt: new Date(Date.now() + this.refreshTtl * 1000),
      },
    });
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    return { ...tokens, sessionId };
  }

  async refresh(principal: RefreshPrincipal): Promise<AuthTokens> {
    if (!principal.sessionId) throw new UnauthorizedException('Session expired');
    const session = await this.prisma.userSession.findFirst({
      where: {
        id: principal.sessionId,
        userId: principal.userId,
        organizationId: principal.organizationId,
        revokedAt: null,
        deletedAt: null,
        expiresAt: { gt: new Date() },
        user: { deletedAt: null, status: 'active' },
      },
      select: { id: true, refreshTokenHash: true },
    });
    if (!session) throw new UnauthorizedException('Session expired');

    const presented = hashToken(principal.token);
    if (!safeEqualHex(presented, session.refreshTokenHash)) {
      await this.revokeForReuse(session.id, principal.userId, principal.organizationId);
      throw new UnauthorizedException('Refresh token reuse detected; please sign in again');
    }
    const jti = randomUUID();
    const tokens = await this.sign(principal.userId, principal.organizationId, session.id, jti);
    // Compare-and-swap so two concurrent refreshes with the same token can't both win.
    const { count } = await this.prisma.userSession.updateMany({
      where: { id: session.id, refreshTokenHash: presented, revokedAt: null },
      data: { refreshTokenHash: hashToken(tokens.refreshToken), jti, lastSeenAt: new Date() },
    });
    if (count === 0) {
      await this.revokeForReuse(session.id, principal.userId, principal.organizationId);
      throw new UnauthorizedException('Refresh token reuse detected; please sign in again');
    }
    return tokens;
  }

  async list(user: RequestUser): Promise<SessionDto[]> {
    const rows = await this.prisma.userSession.findMany({
      where: { userId: user.id, organizationId: user.organizationId, revokedAt: null, deletedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      userAgent: r.userAgent,
      deviceLabel: r.deviceLabel,
      ip: r.ip,
      lastSeenAt: r.lastSeenAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
      current: r.id === user.sessionId,
    }));
  }

  async revoke(user: RequestUser, sessionId: string, reason = 'revoked'): Promise<void> {
    const { count } = await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId: user.id, organizationId: user.organizationId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    if (count === 0) throw new NotFoundException({ message: 'Session not found', details: { id: sessionId } });
    await this.audit.record({ actor: user, action: 'session.revoke', entityType: 'user', entityId: user.id, after: { sessionId, reason } });
  }

  /** Revokes every session of the user (optionally keeping one, e.g. the caller's). Returns the count. */
  async revokeAll(userId: string, organizationId: string, reason: string, exceptSessionId?: string): Promise<number> {
    const { count } = await this.prisma.userSession.updateMany({
      where: { userId, organizationId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    // Legacy single-session hash (pre user_sessions) is cleared too.
    await this.prisma.user.update({ where: { id: userId }, data: { refreshTokenHash: null } });
    return count;
  }

  async logoutAll(user: RequestUser): Promise<{ revoked: number }> {
    const revoked = await this.revokeAll(user.id, user.organizationId, 'logout_all');
    await this.audit.record({ actor: user, action: 'session.logout_all', entityType: 'user', entityId: user.id, after: { revoked } });
    return { revoked };
  }

  private async revokeForReuse(sessionId: string, userId: string, organizationId: string): Promise<void> {
    this.logger.warn(`Refresh token reuse detected for user ${userId}; revoking session ${sessionId}`);
    await this.prisma.userSession.updateMany({ where: { id: sessionId }, data: { revokedAt: new Date(), revokedReason: 'refresh_token_reuse' } });
    await this.audit.record({ actor: { id: userId, organizationId }, action: 'refresh_token_reuse', entityType: 'user', entityId: userId });
  }

  private async sign(userId: string, organizationId: string, sid: string, jti: string): Promise<AuthTokens> {
    const access: AccessTokenPayload = { sub: userId, org: organizationId, typ: 'access', sid };
    const refresh: RefreshTokenPayload = { sub: userId, org: organizationId, typ: 'refresh', jti, sid };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(access, { secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }), expiresIn: this.accessTtl }),
      this.jwt.signAsync(refresh, { secret: this.config.get('JWT_REFRESH_SECRET', { infer: true }), expiresIn: this.refreshTtl }),
    ]);
    return { accessToken, refreshToken, expiresIn: this.accessTtl };
  }
}
