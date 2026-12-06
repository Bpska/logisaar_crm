import { generateApiKey, hashApiKey, looksLikeApiKey } from './api-key.crypto';

describe('api-key.crypto', () => {
  it('generates a key whose hash matches hashApiKey(fullKey)', () => {
    const { fullKey, keyHash, keyPrefix } = generateApiKey();
    expect(fullKey.startsWith('lsk_')).toBe(true);
    expect(hashApiKey(fullKey)).toBe(keyHash);
    expect(keyPrefix).toBe(fullKey.slice(0, keyPrefix.length));
  });

  it('never reproduces the same key twice', () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.fullKey).not.toBe(b.fullKey);
    expect(a.keyHash).not.toBe(b.keyHash);
  });

  it('a tampered key hashes to something different', () => {
    const { fullKey, keyHash } = generateApiKey();
    const tampered = fullKey.slice(0, -1) + (fullKey.endsWith('0') ? '1' : '0');
    expect(hashApiKey(tampered)).not.toBe(keyHash);
  });

  it('looksLikeApiKey recognizes the lsk_ shape and rejects JWTs', () => {
    const { fullKey } = generateApiKey();
    expect(looksLikeApiKey(fullKey)).toBe(true);
    expect(looksLikeApiKey('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc123')).toBe(false);
    expect(looksLikeApiKey('lsk_short')).toBe(false);
  });
});
