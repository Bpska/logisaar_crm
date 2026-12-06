import { randomBytes } from 'node:crypto';
import { authenticator } from 'otplib';

/** TOTP (RFC 6238, 30s step, 6 digits) accepting one step of clock drift either way. */
export const totp = authenticator.clone({ window: 1 });

export function generateTotpSecret(): string {
  return totp.generateSecret(20);
}

export function totpUri(accountName: string, secret: string, issuer = 'Logisaar CRM'): string {
  return totp.keyuri(accountName, issuer, secret);
}

/** Pure: is `code` a valid TOTP for `secret` (now, +-30s)? Non-numeric input is rejected outright. */
export function verifyTotp(code: string, secret: string): boolean {
  const token = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(token)) return false;
  try {
    return totp.check(token, secret);
  } catch {
    return false;
  }
}

/** `abcde-12345` style one-time recovery codes. */
export function generateBackupCodes(count: number): string[] {
  return Array.from({ length: count }, () => {
    const raw = randomBytes(5).toString('hex');
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

/** Lower-case and strip separators so `ABCDE 12345` matches `abcde-12345`. */
export function normalizeBackupCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Short human label from a User-Agent string, e.g. "Chrome on macOS". */
export function describeDevice(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /OPR\//.test(ua)
      ? 'Opera'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Firefox\//.test(ua)
          ? 'Firefox'
          : /Safari\//.test(ua)
            ? 'Safari'
            : /curl|supertest|node|axios|okhttp/i.test(ua)
              ? 'API client'
              : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iOS/.test(ua)
        ? 'iOS'
        : /Mac OS X|Macintosh/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : null;
  return os ? `${browser} on ${os}` : browser;
}
