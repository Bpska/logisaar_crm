import type { ConfigService } from '@nestjs/config';
import type { AuditService } from '../../common/audit/audit.service';
import type { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { buildUnsubscribeToken } from './lib/tracking';
import type { UnsubscribesRepository } from './email-hub.repository';
import { UnsubscribesService } from './unsubscribes.service';

const ORG = 'org-1';
const SECRET = 'secret';
const user = { id: 'user-1', organizationId: ORG } as RequestUser;

function setup() {
  const unsubscribes = {
    findByEmail: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockImplementation((_orgId: string, data: Record<string, unknown>) => Promise.resolve({ id: 'unsub-1', organizationId: ORG, at: new Date(), ...data })),
    update: jest.fn().mockImplementation((_orgId: string, id: string, data: Record<string, unknown>) => Promise.resolve({ id, organizationId: ORG, at: new Date(), ...data })),
    softDelete: jest.fn().mockResolvedValue({ id: 'unsub-1' }),
    findPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const config = { get: () => SECRET };
  const service = new UnsubscribesService(
    unsubscribes as unknown as UnsubscribesRepository,
    audit as unknown as AuditService,
    tx as unknown as TransactionService,
    config as unknown as ConfigService,
  );
  return { service, unsubscribes, audit };
}

describe('UnsubscribesService.create', () => {
  it('creates a new manual suppression, lowercasing the email, and records audit', async () => {
    const { service, unsubscribes, audit } = setup();
    const result = await service.create(user, { email: 'Foo@Bar.com', reason: 'requested' } as never);
    expect(unsubscribes.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ email: 'foo@bar.com', source: 'manual', reason: 'requested' }), expect.anything());
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'create' }), expect.anything());
    expect(result.email).toBe('foo@bar.com');
  });

  it('updates the existing row instead of duplicating, and skips audit', async () => {
    const { service, unsubscribes, audit } = setup();
    unsubscribes.findByEmail.mockResolvedValue({ id: 'unsub-1', reason: 'old' });
    await service.create(user, { email: 'a@b.com', reason: 'new reason' } as never);
    expect(unsubscribes.update).toHaveBeenCalledWith(ORG, 'unsub-1', { reason: 'new reason' }, expect.anything());
    expect(unsubscribes.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('UnsubscribesService.remove', () => {
  it('soft-deletes the suppression (re-subscribe) and audits', async () => {
    const { service, unsubscribes, audit } = setup();
    await service.remove(user, 'unsub-1');
    expect(unsubscribes.softDelete).toHaveBeenCalledWith(ORG, 'unsub-1', expect.anything());
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'delete', entityId: 'unsub-1' }), expect.anything());
  });
});

describe('UnsubscribesService.confirm', () => {
  it('records the unsubscribe for a valid token', async () => {
    const { service, unsubscribes } = setup();
    const token = buildUnsubscribeToken({ orgId: ORG, email: 'a@b.com' }, SECRET);
    const result = await service.confirm(token);
    expect(result).toEqual({ unsubscribed: true, email: 'a@b.com' });
    expect(unsubscribes.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ email: 'a@b.com', source: 'link', token }), expect.anything());
  });

  it('is idempotent: does not duplicate an already-suppressed address', async () => {
    const { service, unsubscribes } = setup();
    unsubscribes.findByEmail.mockResolvedValue({ id: 'existing' });
    const token = buildUnsubscribeToken({ orgId: ORG, email: 'a@b.com' }, SECRET);
    const result = await service.confirm(token);
    expect(result).toEqual({ unsubscribed: true, email: 'a@b.com' });
    expect(unsubscribes.create).not.toHaveBeenCalled();
  });

  it('rejects a tampered/invalid token without touching the database', async () => {
    const { service, unsubscribes } = setup();
    const result = await service.confirm('bad.token');
    expect(result).toEqual({ unsubscribed: false, email: '' });
    expect(unsubscribes.findByEmail).not.toHaveBeenCalled();
    expect(unsubscribes.create).not.toHaveBeenCalled();
  });
});
