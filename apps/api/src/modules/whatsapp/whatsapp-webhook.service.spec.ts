import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { TransactionService } from '../../common/prisma/transaction.service';
import type { MessagesRepository } from '../comms/comms.repository';
import type { CommsThreadsService } from '../comms/threads.service';
import type { ContactsRepository } from '../contacts/contacts.repository';
import type { IntegrationsService } from '../integrations/integrations.service';
import type { LeadsRepository } from '../leads/leads.repository';
import type { NotificationsService } from '../notifications/notifications.service';
import { computeMetaSignature, verifyMetaSignature } from './lib/webhook';
import type { WebhookLogRepository } from './whatsapp-webhook.repository';
import { WhatsappWebhookService } from './whatsapp-webhook.service';

const SECRET = 'app-secret';
const VERIFY = 'verify-me';
const ORG = '11111111-1111-4111-8111-111111111111';
const OWNER = '22222222-2222-4222-8222-222222222222';

function statusPayload(status = 'delivered', wamid = 'wamid.A') {
  return { entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: wamid, status, timestamp: '1760000000' }] } }] }] };
}
function inboundPayload(wamid = 'wamid.IN1') {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: 'PN1', display_phone_number: '911234567890' },
              contacts: [{ wa_id: '919437000111', profile: { name: 'Asha' } }],
              messages: [{ id: wamid, from: '919437000111', type: 'text', timestamp: '1760000000', text: { body: 'Hello there' } }],
            },
          },
        ],
      },
    ],
  };
}
const sign = (payload: unknown, secret = SECRET) => {
  const raw = Buffer.from(JSON.stringify(payload));
  return { raw, sig: computeMetaSignature(raw, secret) };
};

function setup(env: Record<string, string | undefined> = { WHATSAPP_APP_SECRET: SECRET, WHATSAPP_VERIFY_TOKEN: VERIFY }) {
  const logs = {
    begin: jest.fn().mockResolvedValue({ log: { id: 'log-1' }, duplicate: false }),
    finish: jest.fn().mockResolvedValue(undefined),
    defaultOrganizationId: jest.fn().mockResolvedValue(ORG),
    findMessageOrgByWamid: jest.fn().mockResolvedValue(null),
  };
  const integrations = { resolveByExternalAccount: jest.fn().mockResolvedValue({ organizationId: ORG }) };
  const message = { id: 'msg-1', status: 'sent', providerMessageId: 'wamid.A' };
  const threads = {
    updateStatus: jest.fn().mockResolvedValue(message),
    matchPartyByPhone: jest.fn().mockResolvedValue({ clientId: 'client-1', leadId: null, contactId: null, ownerId: OWNER, displayName: 'Asha Verma' }),
    resolveThread: jest.fn().mockResolvedValue({ row: { id: 'conv-1' }, created: true }),
    appendMessage: jest.fn().mockResolvedValue({ id: 'msg-in' }),
  };
  const messages = { findByProviderId: jest.fn().mockResolvedValue(message) };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const contacts = { update: jest.fn().mockResolvedValue({}) };
  const leads = { update: jest.fn().mockResolvedValue({}) };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const config = { get: (k: string) => env[k] };
  const events = { emit: jest.fn() };
  const service = new WhatsappWebhookService(
    logs as unknown as WebhookLogRepository,
    integrations as unknown as IntegrationsService,
    threads as unknown as CommsThreadsService,
    messages as unknown as MessagesRepository,
    notifications as unknown as NotificationsService,
    contacts as unknown as ContactsRepository,
    leads as unknown as LeadsRepository,
    tx as unknown as TransactionService,
    config as unknown as ConfigService,
    events as unknown as EventEmitter2,
  );
  return { service, logs, integrations, threads, messages, notifications, contacts, leads, events };
}

describe('verifyMetaSignature', () => {
  const raw = Buffer.from('{"a":1}');
  it('accepts the HMAC-SHA256 of the exact raw bytes', () => {
    expect(verifyMetaSignature(raw, computeMetaSignature(raw, SECRET), SECRET)).toBe(true);
  });
  it('rejects a tampered body, wrong secret, missing or malformed header', () => {
    const sig = computeMetaSignature(raw, SECRET);
    expect(verifyMetaSignature(Buffer.from('{"a":2}'), sig, SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, sig, 'other')).toBe(false);
    expect(verifyMetaSignature(raw, undefined, SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, 'sha256=zz', SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, sig, undefined)).toBe(false);
  });
});

describe('WhatsappWebhookService.verifyChallenge', () => {
  it('echoes the challenge when mode and token match', () => {
    expect(setup().service.verifyChallenge('subscribe', VERIFY, '12345')).toBe('12345');
  });
  it('rejects a wrong token, wrong mode, or an unconfigured verify token', () => {
    const { service } = setup();
    expect(() => service.verifyChallenge('subscribe', 'nope', '1')).toThrow(ForbiddenException);
    expect(() => service.verifyChallenge('unsubscribe', VERIFY, '1')).toThrow(ForbiddenException);
    expect(() => service.verifyChallenge('subscribe', undefined, '1')).toThrow(ForbiddenException);
    expect(() => setup({ WHATSAPP_APP_SECRET: SECRET }).service.verifyChallenge('subscribe', '', '1')).toThrow(ForbiddenException);
  });
});

describe('WhatsappWebhookService.handle', () => {
  it('rejects a bad signature without touching the database', async () => {
    const { service, logs } = setup();
    const payload = statusPayload();
    const { raw } = sign(payload);
    await expect(service.handle(raw, computeMetaSignature(raw, 'wrong'), payload)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handle(raw, undefined, payload)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(logs.begin).not.toHaveBeenCalled();
  });

  it('rejects everything when no app secret is configured', async () => {
    const { service } = setup({ WHATSAPP_VERIFY_TOKEN: VERIFY });
    const payload = statusPayload();
    const { raw, sig } = sign(payload);
    await expect(service.handle(raw, sig, payload)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('applies a delivery status to the message found by provider id and marks the log processed', async () => {
    const { service, logs, threads, messages } = setup();
    const payload = statusPayload('delivered');
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload);
    expect(out).toMatchObject({ received: 1, processed: 1, duplicates: 0, failed: 0 });
    expect(logs.begin).toHaveBeenCalledWith(expect.objectContaining({ organizationId: ORG, eventId: 'wamid.A:delivered', eventType: 'status:delivered', signatureValid: true }));
    expect(messages.findByProviderId).toHaveBeenCalledWith(ORG, 'wamid.A', expect.anything());
    expect(threads.updateStatus).toHaveBeenCalledWith(ORG, expect.objectContaining({ id: 'msg-1' }), 'delivered', expect.objectContaining({ at: expect.any(Date) }), expect.anything());
    expect(logs.finish).toHaveBeenCalledWith('log-1', 'processed');
  });

  it('passes the failure reason through for failed statuses', async () => {
    const { service, threads } = setup();
    const payload = { entry: [{ changes: [{ value: { metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.A', status: 'failed', timestamp: '1', errors: [{ code: 131026, message: 'Undeliverable' }] }] } }] }] };
    const { raw, sig } = sign(payload);
    await service.handle(raw, sig, payload);
    expect(threads.updateStatus).toHaveBeenCalledWith(ORG, expect.anything(), 'failed', expect.objectContaining({ error: 'Undeliverable' }), expect.anything());
  });

  it('is idempotent: a duplicate event id is a no-op that still resolves', async () => {
    const { service, logs, threads, notifications } = setup();
    logs.begin.mockResolvedValue({ log: { id: 'log-1' }, duplicate: true });
    const payload = inboundPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload);
    expect(out).toMatchObject({ received: 1, duplicates: 1, processed: 0, failed: 0 });
    expect(threads.appendMessage).not.toHaveBeenCalled();
    expect(threads.updateStatus).not.toHaveBeenCalled();
    expect(notifications.create).not.toHaveBeenCalled();
    expect(logs.finish).not.toHaveBeenCalled();
  });

  it('ignores a status for an unknown message', async () => {
    const { service, messages, logs, threads } = setup();
    messages.findByProviderId.mockResolvedValue(null);
    const payload = statusPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload);
    expect(out.ignored).toBe(1);
    expect(threads.updateStatus).not.toHaveBeenCalled();
    expect(logs.finish).toHaveBeenCalledWith('log-1', 'ignored');
  });

  it('stores an inbound message as received on the matched thread and notifies the owner', async () => {
    const { service, threads, notifications, events, messages } = setup();
    messages.findByProviderId.mockResolvedValue(null);
    const payload = inboundPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload);
    expect(out.processed).toBe(1);
    expect(threads.matchPartyByPhone).toHaveBeenCalledWith(ORG, '+919437000111', expect.anything());
    expect(threads.resolveThread).toHaveBeenCalledWith(ORG, expect.objectContaining({ channel: 'whatsapp', participantAddress: '+919437000111', clientId: 'client-1', assigneeId: OWNER }), expect.anything());
    expect(threads.appendMessage).toHaveBeenCalledWith(
      ORG,
      'conv-1',
      expect.objectContaining({ direction: 'inbound', status: 'received', body: 'Hello there', providerMessageId: 'wamid.IN1', fromAddress: '+919437000111' }),
      expect.anything(),
    );
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ organizationId: ORG, userId: OWNER, type: 'message_received' }));
    expect(events.emit).toHaveBeenCalledWith('message.received', expect.objectContaining({ organizationId: ORG, entityType: 'client', entityId: 'client-1' }));
  });

  it('acknowledges processing errors, marking the log failed so a redelivery retries', async () => {
    const { service, logs, threads, messages } = setup();
    messages.findByProviderId.mockResolvedValue({ id: 'm', status: 'sent' });
    threads.updateStatus.mockRejectedValue(new Error('db down'));
    const payload = statusPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload);
    expect(out.failed).toBe(1);
    expect(logs.finish).toHaveBeenCalledWith('log-1', 'failed', 'db down');
  });

  it('falls back to the env-configured phone number / message lookup when no integration matches', async () => {
    const { service, integrations, logs } = setup({ WHATSAPP_APP_SECRET: SECRET, WHATSAPP_PHONE_NUMBER_ID: 'PN1' });
    integrations.resolveByExternalAccount.mockResolvedValue(null);
    const payload = inboundPayload();
    const { raw, sig } = sign(payload);
    await service.handle(raw, sig, payload);
    expect(logs.defaultOrganizationId).toHaveBeenCalled();
    expect(logs.begin).toHaveBeenCalledWith(expect.objectContaining({ organizationId: ORG }));
  });

  it('ignores events for an unknown phone number id (no tenant)', async () => {
    const { service, integrations, logs } = setup();
    integrations.resolveByExternalAccount.mockResolvedValue(null);
    const payload = inboundPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload);
    expect(out.ignored).toBe(1);
    expect(logs.begin).toHaveBeenCalledWith(expect.objectContaining({ organizationId: null }));
  });
});
