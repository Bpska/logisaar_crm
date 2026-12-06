import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Channel, MessageStatus, Prisma } from '@prisma/client';
import type { Db } from '../../common/prisma/prisma.types';
import { ClientsRepository } from '../clients/clients.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';
import type { ConversationRow, MessageRow } from './comms.repository';
import { ConversationsRepository, MessagesRepository } from './comms.repository';
import { nextMessageStatus } from './lib/message-status';
import { phoneSuffix } from './lib/phone';

export interface ThreadInput {
  channel: Channel;
  participantAddress?: string | null;
  clientId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  subject?: string | null;
  assigneeId?: string | null;
}

export interface PartyMatch {
  clientId: string | null;
  leadId: string | null;
  contactId: string | null;
  /** Who should be told about an inbound message (assignee / account manager / lead owner). */
  ownerId: string | null;
  displayName: string | null;
}

export const MESSAGE_STATUS_CHANGED = 'message.status_changed';
export interface MessageStatusChangedEvent {
  organizationId: string;
  messageId: string;
  campaignId: string | null;
  status: MessageStatus;
}

/**
 * Shared thread/message plumbing for every channel (email, WhatsApp, notes, campaigns,
 * automations). Everything here is user-agnostic: callers pass the tenant explicitly.
 */
@Injectable()
export class CommsThreadsService {
  constructor(
    private readonly conversations: ConversationsRepository,
    private readonly messages: MessagesRepository,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly events: EventEmitter2,
  ) {}

  /** Reuses the open thread for (channel, participant, party) or creates one. */
  async resolveThread(orgId: string, input: ThreadInput, db?: Db): Promise<{ row: ConversationRow; created: boolean }> {
    const where: Prisma.ConversationWhereInput = {
      channel: input.channel,
      status: { not: 'closed' },
      ...(input.participantAddress ? { participantAddress: { equals: input.participantAddress, mode: 'insensitive' } } : { participantAddress: null }),
      ...(input.clientId ? { clientId: input.clientId } : {}),
      ...(!input.clientId && input.leadId ? { leadId: input.leadId } : {}),
      ...(!input.clientId && !input.leadId && input.contactId ? { contactId: input.contactId } : {}),
    };
    const existing = await this.conversations.findFirst(orgId, where, db);
    if (existing) return { row: existing, created: false };
    const row = await this.conversations.create(
      orgId,
      {
        channel: input.channel,
        participantAddress: input.participantAddress ?? null,
        clientId: input.clientId ?? null,
        leadId: input.leadId ?? null,
        contactId: input.contactId ?? null,
        assigneeId: input.assigneeId ?? null,
        subject: input.subject ?? null,
        externalThreadId: input.channel === 'whatsapp' ? (input.participantAddress ?? null) : null,
      },
      db,
    );
    return { row, created: true };
  }

  /** Inserts a message and bumps the thread (lastMessageAt, unread counter for inbound). */
  async appendMessage(
    orgId: string,
    conversationId: string,
    data: Omit<Prisma.MessageUncheckedCreateInput, 'organizationId' | 'conversationId'>,
    db?: Db,
  ): Promise<MessageRow> {
    const message = await this.messages.create(orgId, { ...data, conversationId }, db);
    await this.conversations.update(
      orgId,
      conversationId,
      {
        lastMessageAt: message.createdAt,
        ...(data.direction === 'inbound' ? { unreadCount: { increment: 1 }, status: 'open', lastInboundAt: message.createdAt } : {}),
      },
      db,
    );
    return message;
  }

  /** Forward-only status update (receipts can arrive out of order). Emits `message.status_changed`. */
  async updateStatus(
    orgId: string,
    message: MessageRow,
    incoming: MessageStatus,
    extra: { providerMessageId?: string; error?: string | null; at?: Date } = {},
    db?: Db,
  ): Promise<MessageRow> {
    const status = nextMessageStatus(message.status, incoming);
    const at = extra.at ?? new Date();
    const data: Prisma.MessageUncheckedUpdateInput = {
      ...(extra.providerMessageId ? { providerMessageId: extra.providerMessageId } : {}),
    };
    if (status !== message.status) {
      data.status = status;
      if (status === 'sent') data.sentAt = at;
      if (status === 'delivered') {
        data.deliveredAt = at;
        if (!message.sentAt) data.sentAt = at;
      }
      if (status === 'read') {
        data.readAt = at;
        if (!message.deliveredAt) data.deliveredAt = at;
        if (!message.sentAt) data.sentAt = at;
      }
      if (status === 'failed') {
        data.failedAt = at;
        data.error = extra.error ?? 'Delivery failed';
      }
    } else if (extra.error !== undefined) {
      data.error = extra.error;
    }
    if (Object.keys(data).length === 0) return message;
    const updated = await this.messages.update(orgId, message.id, data, db);
    if (status !== message.status) {
      const event: MessageStatusChangedEvent = { organizationId: orgId, messageId: message.id, campaignId: message.campaignId, status };
      this.events.emit(MESSAGE_STATUS_CHANGED, event);
    }
    return updated;
  }

  /**
   * Matches a phone number to a contact, then client, then lead (by last 10 digits).
   * Contact -> its client/lead; unknown numbers return all nulls.
   */
  async matchPartyByPhone(orgId: string, phone: string, db?: Db): Promise<PartyMatch> {
    const suffix = phoneSuffix(phone);
    const none: PartyMatch = { clientId: null, leadId: null, contactId: null, ownerId: null, displayName: null };
    if (suffix.length < 7) return none;
    const contact = await this.contacts.findFirst(orgId, { OR: [{ whatsappNumber: { endsWith: suffix } }, { phone: { endsWith: suffix } }] }, db);
    if (contact) {
      const client = contact.clientId ? await this.clients.findOne(orgId, contact.clientId, db) : null;
      const lead = !client && contact.leadId ? await this.leads.findOne(orgId, contact.leadId, db) : null;
      return {
        clientId: client?.id ?? null,
        leadId: lead?.id ?? null,
        contactId: contact.id,
        ownerId: client?.accountManagerId ?? lead?.ownerId ?? null,
        displayName: [contact.firstName, contact.lastName].filter(Boolean).join(' '),
      };
    }
    const client = await this.clients.findFirst(orgId, { phone: { endsWith: suffix } }, db);
    if (client) return { clientId: client.id, leadId: null, contactId: null, ownerId: client.accountManagerId, displayName: client.name };
    const lead = await this.leads.findFirst(orgId, { OR: [{ whatsappNumber: { endsWith: suffix } }, { phone: { endsWith: suffix } }] }, db);
    if (lead) return { clientId: null, leadId: lead.id, contactId: null, ownerId: lead.ownerId, displayName: lead.name };
    return none;
  }
}
