import { BadRequestException } from '@nestjs/common';
import { GdprService } from './gdpr.service';

const ORG = 'org-1';
const CLIENT_ID = 'client-1';
const USER = { id: 'user-1', organizationId: ORG } as never;

function makeDb(client: Record<string, unknown>) {
  return {
    contact: { findMany: jest.fn().mockResolvedValue([{ id: 'c1' }]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    conversation: { findMany: jest.fn().mockResolvedValue([{ id: 'conv1' }]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    message: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
    note: { findMany: jest.fn().mockResolvedValue([{ id: 'n1' }]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    file: { findMany: jest.fn().mockResolvedValue([{ id: 'f1', bucket: 'local', storageKey: 'k1' }]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    client: { update: jest.fn().mockResolvedValue({ ...client, name: '[deleted]' }) },
  };
}

describe('GdprService.delete', () => {
  it('rejects without an explicit confirm: true', async () => {
    const service = new GdprService({} as never, {} as never, {} as never, {} as never, {} as never);
    await expect(service.delete(USER, CLIENT_ID, { confirm: false, reason: 'test' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('hard-deletes personal data, anonymizes the client, and writes the audit entry before anonymizing', async () => {
    const clientBefore = { id: CLIENT_ID, organizationId: ORG, name: 'Acme Hospital', email: 'a@acme.in' };
    const db = makeDb(clientBefore);
    const clientsRepo = { findOneOrFail: jest.fn().mockResolvedValue(clientBefore) };
    const storage = { remove: jest.fn().mockResolvedValue(undefined) };
    const calls: string[] = [];
    const audit = { record: jest.fn().mockImplementation(async () => calls.push('audit')) };
    const tx = { run: (fn: (db: unknown) => Promise<unknown>) => fn(db) };
    db.client.update.mockImplementation(async () => {
      calls.push('anonymize');
      return { ...clientBefore, name: '[deleted]' };
    });

    const service = new GdprService(clientsRepo as never, {} as never, storage as never, audit as never, tx as never);
    const result = await service.delete(USER, CLIENT_ID, { confirm: true, reason: 'Right to erasure request' });

    // Audit entry recorded before the anonymizing update.
    expect(calls).toEqual(['audit', 'anonymize']);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'client.gdpr_delete', entityType: 'client', entityId: CLIENT_ID, before: clientBefore }), db);

    // Personal data hard-deleted.
    expect(db.contact.deleteMany).toHaveBeenCalled();
    expect(db.conversation.deleteMany).toHaveBeenCalled();
    expect(db.message.deleteMany).toHaveBeenCalled();
    expect(db.note.deleteMany).toHaveBeenCalled();
    expect(db.file.deleteMany).toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith({ bucket: 'local', storageKey: 'k1' });

    // Client anonymized, not removed; invoices/payments untouched by this service.
    expect(db.client.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: CLIENT_ID }, data: expect.objectContaining({ name: '[deleted]', email: null }) }));
    expect(result.retentionNote).toMatch(/Invoices and payments are retained/);
    expect(result.counts).toEqual({ contacts: 1, conversations: 1, files: 1, notes: 1 });
  });
});
