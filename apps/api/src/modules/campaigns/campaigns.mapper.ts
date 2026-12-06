import { isoOrNull, jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { CampaignRecipientResponseDto, CampaignResponseDto } from './dto/campaign.dto';
import type { CampaignRecipientRow, CampaignRow } from './campaigns.repository';

export function toCampaignDto(row: CampaignRow): CampaignResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    channel: row.channel,
    status: row.status,
    emailTemplateId: row.emailTemplateId,
    whatsappTemplateId: row.whatsappTemplateId,
    audienceFilter: jsonObject(row.audienceFilter),
    scheduledAt: isoOrNull(row.scheduledAt),
    startedAt: isoOrNull(row.startedAt),
    completedAt: isoOrNull(row.completedAt),
    totalRecipients: row.totalRecipients,
    sentCount: row.sentCount,
    deliveredCount: row.deliveredCount,
    readCount: row.readCount,
    failedCount: row.failedCount,
    createdBy: toUserRef(row.createdBy),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toCampaignRecipientDto(row: CampaignRecipientRow): CampaignRecipientResponseDto {
  return {
    id: row.id,
    campaignId: row.campaignId,
    leadId: row.leadId,
    contactId: row.contactId,
    clientId: row.clientId,
    messageId: row.messageId,
    name: row.name,
    address: row.address,
    status: row.status,
    sentAt: isoOrNull(row.sentAt),
    deliveredAt: isoOrNull(row.deliveredAt),
    readAt: isoOrNull(row.readAt),
    error: row.error,
  };
}
