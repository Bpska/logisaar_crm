import { Injectable, Logger, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import { timingSafeEqual } from 'node:crypto';
import { TransactionService } from '../../common/prisma/transaction.service';
import { MessagesRepository } from '../comms/comms.repository';
import { toE164 } from '../comms/lib/phone';
import { CommsThreadsService } from '../comms/threads.service';
import { ContactsRepository } from '../contacts/contacts.repository';
import { IntegrationsService } from '../integrations/integrations.service';
import { LeadsRepository } from '../leads/leads.repository';
import { NotificationsService } from '../notifications/notifications.service';
import type { WhatsappInboundEvent, WhatsappStatusEvent, WhatsappWebhookEvent } from './lib/webhook';
import { extractWebhookEvents, verifyMetaSignature } from './lib/webhook';
import { WebhookLogRepository } from './whatsapp-webhook.repository';

export const MESSAGE_RECEIVED = 'message.received';
export interface MessageReceivedEvent {
  organizationId: string;
  entityType: 'client' | 'lead' | 'contact' | 'conversation';
  entityId: string;
  conversationId: string;
  messageId: string;
  entity: { channel: 'whatsapp'; from: string; body: string; clientId: string | null; leadId: string | null; contactId: string | null };
}

export interface WebhookOutcome {
  received: number;
  processed: number;
  ignored: number;
  duplicates: number;
  failed: number;
}

type EventResult = 'processed' | 'ignored';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

@Injectable()
export class WhatsappWebhookService {
  private readonly logger = new Logger(WhatsappWebhookService.name);

  constructor(
    private readonly logs: WebhookLogRepository,
    private readonly integrations: IntegrationsService,
    private readonly threads: CommsThreadsService,
    private readonly messages: MessagesRepository,
    private readonly notifications: NotificationsService,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
    private readonly events: EventEmitter2,
  ) {}

  /** GET /webhooks/whatsapp: Meta's subscription handshake. Returns the challenge to echo. */
  verifyChallenge(mode: string | undefined, token: string | undefined, challenge: string | undefined): string {
    const expected = this.config.get<string>('WHATSAPP_VERIFY_TOKEN');
    if (mode !== 'subscribe' || !expected || !token || !safeEqual(token, expected)) {
      throw new ForbiddenException({ message: 'Webhook verification failed' });
    }
    return challenge ?? '';
  }

  /**
   * POST /webhooks/whatsapp. Rejects (401) only bad signatures; everything else is acknowledged so Meta
   * never retries on our internal errors. Each event is idempotent via webhooks_log(provider, eventId).
   */
  async handle(
    rawBody: Buffer | string | undefined,
    signature: string | undefined,
    payload: unknown,
    headers: Record<string, string | string[] | undefined> = {},
  ): Promise<WebhookOutcome> {
    if (!verifyMetaSignature(rawBody, signature, this.config.get<string>('WHATSAPP_APP_SECRET'))) {
      throw new UnauthorizedException({ message: 'Invalid webhook signature' });
    }
    const outcome: WebhookOutcome = { received: 0, processed: 0, ignored: 0, duplicates: 0, failed: 0 };
    const stored = {
      'user-agent': String(headers['user-agent'] ?? ''),
      'x-forwarded-for': String(headers['x-forwarded-for'] ?? ''),
    } satisfies Prisma.InputJsonObject;

    for (const event of extractWebhookEvents(payload)) {
      outcome.received++;
      let logId: string | null = null;
      try {
        const orgId = await this.resolveOrganization(event);
        const { log, duplicate } = await this.logs.begin({
          organizationId: orgId,
          eventId: event.eventId,
          eventType: event.kind === 'status' ? `status:${event.status}` : `message:${event.type}`,
          payload: event.raw as Prisma.InputJsonValue,
          headers: stored,
          signatureValid: true,
        });
        if (duplicate) {
          outcome.duplicates++;
          continue;
        }
        logId = log.id;
        const result: EventResult = orgId ? await this.process(orgId, event) : 'ignored';
        await this.logs.finish(log.id, result);
        outcome[result]++;
      } catch (e) {
        outcome.failed++;
        const message = (e as Error).message;
        this.logger.error(`WhatsApp webhook event ${event.eventId} failed: ${message}`);
        if (logId) await this.logs.finish(logId, 'failed', message).catch(() => undefined);
      }
    }
    return outcome;
  }

  private async process(orgId: string, event: WhatsappWebhookEvent): Promise<EventResult> {
    return event.kind === 'status' ? this.processStatus(orgId, event) : this.processInbound(orgId, event);
  }

  /** Meta phone_number_id -> tenant: connected integration first, then the env-configured number, then the message itself. */
  private async resolveOrganization(event: WhatsappWebhookEvent): Promise<string | null> {
    if (event.phoneNumberId) {
      const integration = await this.integrations.resolveByExternalAccount('whatsapp_cloud', event.phoneNumberId);
      if (integration) return integration.organizationId;
    }
    if (event.kind === 'status') {
      const byMessage = await this.logs.findMessageOrgByWamid(event.wamid);
      if (byMessage) return byMessage;
    }
    const envPhone = this.config.get<string>('WHATSAPP_PHONE_NUMBER_ID');
    if (envPhone && (!event.phoneNumberId || envPhone === event.phoneNumberId)) return this.logs.defaultOrganizationId();
    return null;
  }

  private processStatus(orgId: string, event: WhatsappStatusEvent): Promise<EventResult> {
    return this.tx.run(async (db) => {
      const message = await this.messages.findByProviderId(orgId, event.wamid, db);
      if (!message) return 'ignored';
      await this.threads.updateStatus(orgId, message, event.status, { error: event.status === 'failed' ? (event.error ?? 'Delivery failed') : undefined, at: event.timestamp }, db);
      return 'processed';
    });
  }

  private async processInbound(orgId: string, event: WhatsappInboundEvent): Promise<EventResult> {
    const from = toE164(event.from);
    const result = await this.tx.run(async (db) => {
      if (await this.messages.findByProviderId(orgId, event.wamid, db)) return null;
      const party = await this.threads.matchPartyByPhone(orgId, from, db);
      const { row: thread } = await this.threads.resolveThread(
        orgId,
        { channel: 'whatsapp', participantAddress: from, clientId: party.clientId, leadId: party.leadId, contactId: party.contactId, assigneeId: party.ownerId },
        db,
      );
      const message = await this.threads.appendMessage(
        orgId,
        thread.id,
        {
          channel: 'whatsapp',
          direction: 'inbound',
          status: 'received',
          fromAddress: from,
          toAddress: event.displayPhoneNumber,
          body: event.text,
          providerMessageId: event.wamid,
          sentAt: event.timestamp,
        },
        db,
      );
      if (event.text.trim().toUpperCase() === 'STOP') {
        if (party.contactId) await this.contacts.update(orgId, party.contactId, { optedOutAt: new Date() }, db);
        else if (party.leadId) await this.leads.update(orgId, party.leadId, { optedOutAt: new Date() }, db);
      }
      return { party, thread, message };
    });
    if (!result) return 'ignored';

    const { party, thread, message } = result;
    const who = party.displayName ?? event.profileName ?? from;
    if (party.ownerId) {
      // After commit; a failed notification must not fail (and re-trigger) the webhook.
      await this.notifications
        .create({
          organizationId: orgId,
          userId: party.ownerId,
          type: 'message_received',
          title: `New WhatsApp message from ${who}`,
          body: event.text.slice(0, 200),
          link: '/inbox',
          entityType: 'conversation',
          entityId: thread.id,
          data: { conversationId: thread.id, messageId: message.id },
        })
        .catch((e: Error) => this.logger.warn(`Inbound notification failed: ${e.message}`));
    }
    const target = party.clientId ? ({ type: 'client', id: party.clientId } as const) : party.leadId ? ({ type: 'lead', id: party.leadId } as const) : party.contactId ? ({ type: 'contact', id: party.contactId } as const) : ({ type: 'conversation', id: thread.id } as const);
    const payload: MessageReceivedEvent = {
      organizationId: orgId,
      entityType: target.type,
      entityId: target.id,
      conversationId: thread.id,
      messageId: message.id,
      entity: { channel: 'whatsapp', from, body: event.text, clientId: party.clientId, leadId: party.leadId, contactId: party.contactId },
    };
    this.events.emit(MESSAGE_RECEIVED, payload);
    return 'processed';
  }
}
