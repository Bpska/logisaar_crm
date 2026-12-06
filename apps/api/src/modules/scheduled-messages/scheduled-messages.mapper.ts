import { isoOrNull, jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { ScheduledMessageResponseDto } from './dto/scheduled-message.dto';
import type { ScheduledMessageRow } from './scheduled-messages.repository';

export function toScheduledMessageDto(row: ScheduledMessageRow): ScheduledMessageResponseDto {
  return {
    id: row.id,
    channel: row.channel,
    status: row.status,
    toAddress: row.toAddress,
    subject: row.subject,
    body: row.body,
    emailTemplateId: row.emailTemplateId,
    whatsappTemplateId: row.whatsappTemplateId,
    templateVariables: jsonObject(row.templateVariables),
    clientId: row.clientId,
    leadId: row.leadId,
    contactId: row.contactId,
    conversationId: row.conversationId,
    messageId: row.messageId,
    scheduledFor: row.scheduledFor.toISOString(),
    sentAt: isoOrNull(row.sentAt),
    attempts: row.attempts,
    error: row.error,
    createdBy: toUserRef(row.createdBy),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
