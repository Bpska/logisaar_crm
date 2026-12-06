import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { diffSnapshots } from './audit/audit.service';
import { EncryptionService } from './crypto/encryption.service';
import { buildListArgs, paginate, parseSort } from './pagination/pagination';
import { tenantScope } from './repository/soft-delete';

describe('pagination', () => {
  it('parses multi-field sort with id tie-breaker', () => {
    expect(parseSort('-createdAt,name', ['createdAt', 'name'] as const)).toEqual([
      { createdAt: 'desc' },
      { name: 'asc' },
      { id: 'asc' },
    ]);
  });

  it('rejects unknown sort fields with details', () => {
    expect(() => parseSort('secret', ['name'] as const)).toThrow(BadRequestException);
  });

  it('computes skip/take and meta', () => {
    const args = buildListArgs({ page: 3, pageSize: 10 }, { sortable: ['name'] as const, defaultSort: 'name' });
    expect(args).toMatchObject({ skip: 20, take: 10 });
    expect(paginate([1, 2], 21, { page: 3, pageSize: 10 }).meta).toEqual({ page: 3, pageSize: 10, total: 21, totalPages: 3 });
  });
});

describe('tenantScope', () => {
  it('cannot be overridden by caller filters', () => {
    expect(tenantScope('org-1', { organizationId: 'org-2' })).toEqual({
      AND: [{ organizationId: 'org-2' }, { organizationId: 'org-1', deletedAt: null }],
    });
  });
});

describe('diffSnapshots', () => {
  it('keeps changed scalar keys only and redacts secrets', () => {
    const d = diffSnapshots(
      { id: '1', name: 'a', passwordHash: 'x', updatedAt: new Date(1), owner: { id: 'u' } },
      { id: '1', name: 'b', passwordHash: 'y', updatedAt: new Date(2), owner: { id: 'v' } },
    );
    expect(d).toEqual({ before: { name: 'a' }, after: { name: 'b' } });
  });
});

describe('EncryptionService', () => {
  const svc = new EncryptionService({ get: () => 'ab'.repeat(32) } as unknown as ConfigService<never, true>);

  it('round-trips JSON with AES-256-GCM', () => {
    const enc = svc.encryptJson({ token: 's3cret' }, 'org-1');
    expect(enc.ciphertext).not.toContain('s3cret');
    expect(svc.decryptJson(enc, 'org-1')).toEqual({ token: 's3cret' });
  });

  it('fails on tampering or wrong AAD', () => {
    const enc = svc.encrypt('hello', 'org-1');
    expect(() => svc.decrypt(enc, 'org-2')).toThrow();
    expect(() => svc.decrypt({ ...enc, authTag: Buffer.alloc(16).toString('base64') }, 'org-1')).toThrow();
  });
});
