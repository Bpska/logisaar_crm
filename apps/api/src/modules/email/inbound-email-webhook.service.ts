import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { TransactionService } from '../../common/prisma/transaction.service';
import { ClientsRepository } from '../clients/clients.repository';
import { CommsThreadsService } from '../comms/threads.service';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';

/**
 * Provider-agnostic inbound email payload: a Resend/Postmark/SES inbound-parse webhook would be
 * adapted to this shape before calling `handle()`. Threading tries, in order: the message this
 * replies to (`inReplyTo` matched against `providerMessageId`/our own `Message-Id`), then the
 * sender's address against a contact/client/lead.
 */
export interface InboundEmailPayload {
  messageId?: string;
  inReplyTo?: string;
  from: string;
  to?: string;
  subject?: string;
  text?: string;
  html?: string;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

@Injectable()
export class InboundEmailWebhookService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly threads: CommsThreadsService,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
  ) {}

  /** `POST /webhooks/email-inbound`. Mirrors the other webhooks' shape: 503 unconfigured, 401 on a bad secret, idempotent via webhooks_log. */
  async handle(payload: InboundEmailPayload, secretHeader: string | undefined): Promise<{ status: 'processed' | 'ignored' | 'duplicate' }> {
    const secret = this.config.get<string>('EMAIL_INBOUND_WEBHOOK_SECRET');
    if (!secret) throw new ServiceUnavailableException('Inbound email webhook is not configured (EMAIL_INBOUND_WEBHOOK_SECRET)');
    if (!secretHeader || !safeEqual(secretHeader, secret)) throw new UnauthorizedException({ message: 'Invalid webhook secret' });

    const eventId = payload.messageId || `${payload.from}:${payload.subject ?? ''}:${Date.now()}`;
    const { log, duplicate } = await this.begin(eventId, payload);
    if (duplicate) return { status: 'duplicate' };
    try {
      const result = await this.process(payload);
      await this.finish(log.id, result ? 'processed' : 'ignored');
      return { status: result ? 'processed' : 'ignored' };
    } catch (e) {
      await this.finish(log.id, 'failed', (e as Error).message).catch(() => undefined);
      throw e;
    }
  }

  private async process(payload: InboundEmailPayload): Promise<boolean> {
    const orgId = await this.resolveOrganization(payload);
    if (!orgId) return false;
    const from = payload.from.toLowerCase();
    const party = await this.matchPartyByEmail(orgId, from);
    const text = payload.text ?? '';
    const html = payload.html ?? null;

    return this.tx.run(async (db) => {
      const { row: thread } = await this.threads.resolveThread(
        orgId,
        { channel: 'email', participantAddress: from, clientId: party.clientId, leadId: party.leadId, contactId: party.contactId, subject: payload.subject ?? undefined },
        db,
      );
      await this.threads.appendMessage(
        orgId,
        thread.id,
        { channel: 'email', direction: 'inbound', status: 'received', fromAddress: from, toAddress: payload.to ?? null, subject: payload.subject ?? null, body: text, bodyHtml: html, providerMessageId: payload.messageId ?? null },
        db,
      );
      return true;
    });
  }

  /** Threads to whichever organization owns the message this replies to, else the single-tenant default. */
  private async resolveOrganization(payload: InboundEmailPayload): Promise<string | null> {
    if (payload.inReplyTo) {
      const original = await this.prisma.message.findFirst({ where: { providerMessageId: payload.inReplyTo }, select: { organizationId: true } });
      if (original) return original.organizationId;
    }
    const org = await this.prisma.organization.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    return org?.id ?? null;
  }

  private async matchPartyByEmail(orgId: string, email: string): Promise<{ clientId: string | null; leadId: string | null; contactId: string | null }> {
    const contact = await this.contacts.findFirst(orgId, { email: { equals: email, mode: 'insensitive' } });
    if (contact) return { clientId: contact.clientId, leadId: contact.leadId, contactId: contact.id };
    const client = await this.clients.findFirst(orgId, { email: { equals: email, mode: 'insensitive' } });
    if (client) return { clientId: client.id, leadId: null, contactId: null };
    const lead = await this.leads.findFirst(orgId, { email: { equals: email, mode: 'insensitive' } });
    if (lead) return { clientId: null, leadId: lead.id, contactId: null };
    return { clientId: null, leadId: null, contactId: null };
  }

  private async begin(eventId: string, payload: InboundEmailPayload): Promise<{ log: { id: string }; duplicate: boolean }> {
    try {
      const log = await this.prisma.webhookLog.create({ data: { provider: 'other', eventId, eventType: 'email_inbound', payload: payload as unknown as Prisma.InputJsonValue, status: 'processing', attempts: 1 } });
      return { log, duplicate: false };
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    }
    const existing = await this.prisma.webhookLog.findFirstOrThrow({ where: { provider: 'other', eventId } });
    return { log: existing, duplicate: existing.status !== 'failed' };
  }

  private async finish(id: string, status: 'processed' | 'ignored' | 'failed', error?: string): Promise<void> {
    await this.prisma.webhookLog.update({ where: { id }, data: { status, error: error?.slice(0, 1000) ?? null, processedAt: status === 'failed' ? null : new Date() } });
  }
}
