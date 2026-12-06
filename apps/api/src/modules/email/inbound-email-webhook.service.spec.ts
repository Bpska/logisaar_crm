import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { TransactionService } from '../../common/prisma/transaction.service';
import type { ClientsRepository } from '../clients/clients.repository';
import type { CommsThreadsService } from '../comms/threads.service';
import type { ContactsRepository } from '../contacts/contacts.repository';
import type { LeadsRepository } from '../leads/leads.repository';
import { InboundEmailWebhookService } from './inbound-email-webhook.service';

const SECRET = 'webhook-secret';
const ORG = 'org-1';

function duplicateError() {
  return new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: '5.0.0' });
}

function setup(env: Record<string, string | undefined> = { EMAIL_INBOUND_WEBHOOK_SECRET: SECRET }) {
  const webhookLog = {
    create: jest.fn().mockResolvedValue({ id: 'log-1' }),
    findFirstOrThrow: jest.fn(),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const prisma = {
    webhookLog,
    message: { findFirst: jest.fn().mockResolvedValue(null) },
    organization: { findFirst: jest.fn().mockResolvedValue({ id: ORG }) },
  };
  const threads = {
    resolveThread: jest.fn().mockResolvedValue({ row: { id: 'conv-1' } }),
    appendMessage: jest.fn().mockResolvedValue({ id: 'msg-in' }),
  };
  const clients = { findFirst: jest.fn().mockResolvedValue(null) };
  const contacts = { findFirst: jest.fn().mockResolvedValue(null) };
  const leads = { findFirst: jest.fn().mockResolvedValue(null) };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const config = { get: (k: string) => env[k] };
  const service = new InboundEmailWebhookService(
    prisma as unknown as PrismaService,
    threads as unknown as CommsThreadsService,
    clients as unknown as ClientsRepository,
    contacts as unknown as ContactsRepository,
    leads as unknown as LeadsRepository,
    tx as unknown as TransactionService,
    config as unknown as ConfigService,
  );
  return { service, prisma, threads, clients, contacts, leads, webhookLog };
}

const basePayload = { from: 'sender@example.com', to: 'org@logisaar.in', subject: 'Hi', text: 'Hello', messageId: 'mid-1' };

describe('InboundEmailWebhookService.handle — auth', () => {
  it('rejects with 503 when the secret is not configured', async () => {
    const { service } = setup({});
    await expect(service.handle(basePayload, 'whatever')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects a missing or wrong secret header', async () => {
    const { service } = setup();
    await expect(service.handle(basePayload, undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handle(basePayload, 'wrong')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts the correct secret', async () => {
    const { service } = setup();
    const result = await service.handle(basePayload, SECRET);
    expect(result.status).toBe('processed');
  });
});

describe('InboundEmailWebhookService.handle — threading', () => {
  it('threads to the org owning the message being replied to, by inReplyTo', async () => {
    const { service, prisma, threads } = setup();
    prisma.message.findFirst.mockResolvedValue({ organizationId: 'org-reply-target' });
    await service.handle({ ...basePayload, inReplyTo: 'provider-msg-1' }, SECRET);
    expect(prisma.message.findFirst).toHaveBeenCalledWith({ where: { providerMessageId: 'provider-msg-1' }, select: { organizationId: true } });
    expect(threads.resolveThread).toHaveBeenCalledWith('org-reply-target', expect.objectContaining({ channel: 'email', participantAddress: 'sender@example.com' }), expect.anything());
  });

  it('falls back to matching the sender email against a contact/client/lead for org resolution via default org', async () => {
    const { service, contacts, threads } = setup();
    contacts.findFirst.mockResolvedValue({ clientId: 'client-1', leadId: null, id: 'contact-1' });
    await service.handle(basePayload, SECRET);
    expect(threads.resolveThread).toHaveBeenCalledWith(ORG, expect.objectContaining({ clientId: 'client-1', contactId: 'contact-1' }), expect.anything());
  });

  it('matches by client, then lead, when no contact matches', async () => {
    const { service, clients, threads } = setup();
    clients.findFirst.mockResolvedValue({ id: 'client-2' });
    await service.handle(basePayload, SECRET);
    expect(threads.resolveThread).toHaveBeenCalledWith(ORG, expect.objectContaining({ clientId: 'client-2', contactId: null, leadId: null }), expect.anything());
  });

  it('returns ignored when no organization can be resolved', async () => {
    const { service, prisma } = setup();
    prisma.organization.findFirst.mockResolvedValue(null);
    const result = await service.handle(basePayload, SECRET);
    expect(result.status).toBe('ignored');
  });

  it('appends the inbound message to the resolved thread', async () => {
    const { service, threads } = setup();
    await service.handle(basePayload, SECRET);
    expect(threads.appendMessage).toHaveBeenCalledWith(
      ORG,
      'conv-1',
      expect.objectContaining({ channel: 'email', direction: 'inbound', status: 'received', fromAddress: 'sender@example.com', providerMessageId: 'mid-1' }),
      expect.anything(),
    );
  });
});

describe('InboundEmailWebhookService.handle — idempotency', () => {
  it('is idempotent on redelivery of the same messageId', async () => {
    const { service, webhookLog, threads } = setup();
    webhookLog.create.mockRejectedValue(duplicateError());
    webhookLog.findFirstOrThrow.mockResolvedValue({ id: 'log-1', status: 'processed' });
    const result = await service.handle(basePayload, SECRET);
    expect(result.status).toBe('duplicate');
    expect(threads.appendMessage).not.toHaveBeenCalled();
  });

  it('retries a previously failed delivery instead of treating it as a duplicate', async () => {
    const { service, webhookLog, threads } = setup();
    webhookLog.create.mockRejectedValue(duplicateError());
    webhookLog.findFirstOrThrow.mockResolvedValue({ id: 'log-1', status: 'failed' });
    const result = await service.handle(basePayload, SECRET);
    expect(result.status).toBe('processed');
    expect(threads.appendMessage).toHaveBeenCalled();
  });

  it('marks the log failed when processing throws, so a redelivery can retry', async () => {
    const { service, webhookLog, threads } = setup();
    threads.appendMessage.mockRejectedValue(new Error('db down'));
    await expect(service.handle(basePayload, SECRET)).rejects.toThrow('db down');
    expect(webhookLog.update).toHaveBeenCalledWith({ where: { id: 'log-1' }, data: expect.objectContaining({ status: 'failed', error: 'db down' }) });
  });
});
