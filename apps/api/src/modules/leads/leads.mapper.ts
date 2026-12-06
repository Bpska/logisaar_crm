import { decimalToString, isoOrNull, jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { LeadActivityResponseDto, LeadResponseDto } from './dto/lead-response.dto';
import type { LeadActivityRow, LeadRow } from './leads.repository';

/**
 * Prisma row -> API response. Rules for every mapper:
 *  - list fields explicitly (never spread a row: avoids leaking new/secret columns)
 *  - Decimal -> string via decimalToString, Date -> ISO via isoOrNull/toISOString
 *  - relations -> compact refs (toUserRef)
 */
export function toLeadDto(row: LeadRow): LeadResponseDto {
  const now = new Date();
  return {
    id: row.id,
    organizationId: row.organizationId,
    ownerId: row.ownerId,
    owner: toUserRef(row.owner),
    name: row.name,
    email: row.email,
    phone: row.phone,
    whatsappNumber: row.whatsappNumber,
    companyName: row.companyName,
    designation: row.designation,
    website: row.website,
    industry: row.industry,
    city: row.city,
    state: row.state,
    source: row.source,
    serviceInterest: row.serviceInterest,
    status: row.status,
    score: row.score,
    estimatedValue: decimalToString(row.estimatedValue),
    utmSource: row.utmSource,
    utmMedium: row.utmMedium,
    utmCampaign: row.utmCampaign,
    utmTerm: row.utmTerm,
    utmContent: row.utmContent,
    lostReason: row.lostReason,
    notes: (row as any).notes ?? null,
    nextFollowUpAt: isoOrNull(row.nextFollowUpAt),
    isOverdue: row.status !== 'won' && row.status !== 'lost' && !!row.nextFollowUpAt && row.nextFollowUpAt < now,
    lastContactedAt: isoOrNull(row.lastContactedAt),
    convertedAt: isoOrNull(row.convertedAt),
    convertedClientId: row.convertedClientId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toLeadActivityDto(row: LeadActivityRow): LeadActivityResponseDto {
  return {
    id: row.id,
    leadId: row.leadId,
    type: row.type,
    title: row.title,
    description: row.description,
    metadata: jsonObject(row.metadata),
    user: toUserRef(row.user),
    occurredAt: row.occurredAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}
