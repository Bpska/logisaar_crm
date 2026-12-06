export interface AccessTokenPayload {
  sub: string;
  org: string;
  typ: 'access';
  /** user_sessions.id; revoking the session invalidates the access token too. */
  sid?: string;
}

export interface RefreshTokenPayload {
  sub: string;
  org: string;
  typ: 'refresh';
  /** Random id so every issued refresh token (and its hash) is unique. */
  jti: string;
  sid?: string;
}

/** Short-lived token proving the password step passed; exchanged at POST /auth/2fa/verify. */
export interface TwoFactorTokenPayload {
  sub: string;
  org: string;
  typ: '2fa';
}

/** What JwtRefreshStrategy attaches to req.user on POST /auth/refresh. */
export interface RefreshPrincipal {
  userId: string;
  organizationId: string;
  token: string;
  sessionId?: string;
}

/** Where a sign-in came from (stored on the session). */
export interface ClientInfo {
  ip?: string | null;
  userAgent?: string | null;
}

export const TWO_FACTOR_TOKEN_TTL_SECONDS = 5 * 60;
export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const BACKUP_CODE_COUNT = 10;
