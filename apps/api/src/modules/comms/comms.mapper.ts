import { isoOrNull, toUserRef } from '../../common/mapping/serialize';
import type { CallLogResponseDto } from './dto/call-log.dto';
import type { CannedResponseResponseDto } from './dto/canned-response.dto';
import type { ConversationResponseDto, MessageResponseDto } from './dto/conversation.dto';
import type { CallLogRow, CannedResponseRow, ConversationRow, MessageRow } from './comms.repository';
import { htmlToText, preview } from './lib/html';

type MessageLike = MessageRow | ConversationRow['messages'][number];

function attachments(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? (value.filter((v) => v && typeof v === 'object') as Record<string, unknown>[]) : [];
}

export function toMessageDto(row: MessageLike): MessageResponseDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    channel: row.channel,
    direction: row.direction,
    status: row.status,
    fromAddress: row.fromAddress,
    toAddress: row.toAddress,
    cc: row.cc,
    subject: row.subject,
    body: row.body,
    bodyHtml: row.bodyHtml,
    attachments: attachments(row.attachments),
    providerMessageId: row.providerMessageId,
    author: toUserRef(row.sentBy),
    error: row.error,
    sentAt: isoOrNull(row.sentAt),
    deliveredAt: isoOrNull(row.deliveredAt),
    readAt: isoOrNull(row.readAt),
    failedAt: isoOrNull(row.failedAt),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toConversationDto(row: ConversationRow): ConversationResponseDto {
  // The include loads newest-first (so `take` keeps the latest); the API contract is oldest-first.
  const newestFirst = row.messages;
  const latest = newestFirst[0];
  return {
    id: row.id,
    channel: row.channel,
    status: row.status,
    subject: row.subject,
    clientId: row.clientId,
    client: row.client,
    leadId: row.leadId,
    lead: row.lead,
    contactId: row.contactId,
    contact: row.contact ? { id: row.contact.id, name: [row.contact.firstName, row.contact.lastName].filter(Boolean).join(' ') } : null,
    assigneeId: row.assigneeId,
    assignee: toUserRef(row.assignee),
    participantAddress: row.participantAddress,
    lastMessageAt: isoOrNull(row.lastMessageAt),
    lastMessagePreview: latest ? preview(latest.body ?? (latest.bodyHtml ? htmlToText(latest.bodyHtml) : null)) : null,
    unreadCount: row.unreadCount,
    messages: [...newestFirst].reverse().map(toMessageDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCallLogDto(row: CallLogRow): CallLogResponseDto {
  return {
    id: row.id,
    clientId: row.clientId,
    leadId: row.leadId,
    contactId: row.contactId,
    conversationId: row.conversationId,
    userId: row.userId,
    user: toUserRef(row.user),
    direction: row.direction,
    phoneNumber: row.phoneNumber,
    outcome: row.outcome,
    startedAt: row.startedAt.toISOString(),
    durationSeconds: row.durationSeconds,
    notes: row.notes,
    recordingUrl: row.recordingUrl,
    followUpAt: isoOrNull(row.followUpAt),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toCannedResponseDto(row: CannedResponseRow): CannedResponseResponseDto {
  return {
    id: row.id,
    title: row.title,
    shortcut: row.shortcut,
    body: row.body,
    channel: row.channel,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
