import bcrypt from 'bcryptjs';
import { describeDevice, generateBackupCodes, generateTotpSecret, normalizeBackupCode, totp, verifyTotp } from './totp';
import { TwoFactorService } from './two-factor.service';

describe('TOTP helpers', () => {
  const secret = generateTotpSecret();

  it('accepts the current code and rejects a wrong one', () => {
    const code = totp.generate(secret);
    expect(verifyTotp(code, secret)).toBe(true);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    expect(verifyTotp(wrong, secret)).toBe(false);
  });

  it('tolerates one 30s step of clock drift but not two', () => {
    const now = Date.now();
    const at = (ms: number) => totp.clone({ epoch: ms }).generate(secret);
    expect(verifyTotp(at(now - 30_000), secret)).toBe(true);
    expect(verifyTotp(at(now + 30_000), secret)).toBe(true);
    expect(verifyTotp(at(now - 90_000), secret)).toBe(false);
  });

  it('rejects non-numeric / wrong-length input without throwing', () => {
    expect(verifyTotp('abcdef', secret)).toBe(false);
    expect(verifyTotp('12345', secret)).toBe(false);
    expect(verifyTotp('', secret)).toBe(false);
  });

  it('generates unique backup codes and normalises user input', () => {
    const codes = generateBackupCodes(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[0-9a-f]{5}-[0-9a-f]{5}$/);
    expect(normalizeBackupCode(' ABCDE 12345 ')).toBe('abcde12345');
  });

  it('labels devices from user agents', () => {
    expect(describeDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36')).toBe('Chrome on macOS');
    expect(describeDevice(null)).toBeNull();
  });
});

describe('TwoFactorService.verifyForUser', () => {
  const secret = generateTotpSecret();
  const crypto = { decrypt: jest.fn(() => secret), encrypt: jest.fn() };

  function setup(backupHash: string) {
    const codes = [{ id: 'b1', codeHash: backupHash, usedAt: null as Date | null }];
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue({ twoFactorEnabled: true, twoFactorSecret: '{"ciphertext":"x"}' }) },
      userBackupCode: {
        findMany: jest.fn(() => Promise.resolve(codes.filter((c) => !c.usedAt))),
        updateMany: jest.fn(({ where }: { where: { id: string } }) => {
          const c = codes.find((x) => x.id === where.id && !x.usedAt);
          if (c) c.usedAt = new Date();
          return Promise.resolve({ count: c ? 1 : 0 });
        }),
      },
    };
    return { service: new TwoFactorService(prisma as never, crypto as never, { record: jest.fn() } as never), prisma };
  }

  it('accepts a valid TOTP code', async () => {
    const { service } = setup(await bcrypt.hash('aaaaabbbbb', 4));
    await expect(service.verifyForUser('u1', 'o1', totp.generate(secret))).resolves.toBe(true);
  });

  it('accepts a backup code exactly once', async () => {
    const { service } = setup(await bcrypt.hash('aaaaabbbbb', 4));
    await expect(service.verifyForUser('u1', 'o1', 'AAAAA-BBBBB')).resolves.toBe(true);
    await expect(service.verifyForUser('u1', 'o1', 'aaaaa-bbbbb')).resolves.toBe(false);
  });

  it('rejects everything when 2FA is not enabled', async () => {
    const { service, prisma } = setup('x');
    prisma.user.findFirst.mockResolvedValue({ twoFactorEnabled: false, twoFactorSecret: null });
    await expect(service.verifyForUser('u1', 'o1', totp.generate(secret))).resolves.toBe(false);
  });
});
