import { createHash, randomBytes } from 'node:crypto';

/** Prefix identifying our keys (also makes them greppable in logs / secret scanners). */
export const API_KEY_PREFIX = 'lsk_';

/** Characters shown to the user for identification (kept in `key_prefix`). */
const VISIBLE_PREFIX_LENGTH = 12;

export interface GeneratedApiKey {
  /** The full secret, returned to the caller exactly once. */
  fullKey: string;
  /** sha256 hex digest of `fullKey`, the only thing persisted. */
  keyHash: string;
  /** First `VISIBLE_PREFIX_LENGTH` characters of `fullKey`, safe to store and display. */
  keyPrefix: string;
}

/** Generates a random 32-byte API key: `lsk_<64 hex chars>`. */
export function generateApiKey(): GeneratedApiKey {
  const fullKey = `${API_KEY_PREFIX}${randomBytes(32).toString('hex')}`;
  return { fullKey, keyHash: hashApiKey(fullKey), keyPrefix: fullKey.slice(0, VISIBLE_PREFIX_LENGTH) };
}

export function hashApiKey(fullKey: string): string {
  return createHash('sha256').update(fullKey).digest('hex');
}

/** Cheap shape check before bothering the database (and before treating a JWT as an API key). */
export function looksLikeApiKey(bearerToken: string): boolean {
  return bearerToken.startsWith(API_KEY_PREFIX) && bearerToken.length > API_KEY_PREFIX.length + 16;
}
