import type { Prisma } from '@prisma/client';
import { CLIENT_STATUSES, LEAD_SOURCES, LEAD_STATUSES, SERVICE_TYPES } from '@logisaar/shared-types';
import { toE164 } from '../../comms/lib/phone';

export const AUDIENCE_ENTITIES = ['lead', 'contact', 'client'] as const;
export type AudienceEntity = (typeof AUDIENCE_ENTITIES)[number];
export type CampaignChannel = 'email' | 'whatsapp';

/** Hard cap so one campaign cannot enqueue an unbounded number of sends from a single request. */
export const MAX_RECIPIENTS = 2000;

export interface AudienceFilter {
  entity: AudienceEntity;
  status?: string[];
  source?: string[];
  serviceInterest?: string[];
  ownerId?: string;
  clientId?: string;
  scoreMin?: number;
  tagIds?: string[];
}

export interface DesiredRecipient {
  leadId: string | null;
  contactId: string | null;
  clientId: string | null;
  name: string;
  address: string;
  variables: Record<string, string>;
}

/** Validation errors for an audience filter (empty array = valid). */
export function validateAudienceFilter(filter: AudienceFilter): string[] {
  const errors: string[] = [];
  const bad = (values: string[] | undefined, allowed: readonly string[], name: string) => {
    const invalid = (values ?? []).filter((v) => !allowed.includes(v));
    if (invalid.length) errors.push(`audienceFilter.${name} has invalid values: ${invalid.join(', ')}`);
  };
  if (filter.entity === 'lead') {
    bad(filter.status, LEAD_STATUSES, 'status');
    bad(filter.source, LEAD_SOURCES, 'source');
    bad(filter.serviceInterest, SERVICE_TYPES, 'serviceInterest');
  } else if (filter.entity === 'client') {
    bad(filter.status, CLIENT_STATUSES, 'status');
    if (filter.source?.length || filter.serviceInterest?.length || filter.scoreMin !== undefined) errors.push('source, serviceInterest and scoreMin only apply to lead audiences');
  } else if (filter.status?.length || filter.source?.length || filter.serviceInterest?.length || filter.scoreMin !== undefined) {
    errors.push('contact audiences only support clientId and tagIds filters');
  }
  if (filter.entity !== 'contact' && filter.clientId) errors.push('clientId only applies to contact audiences');
  if (filter.entity === 'client' && filter.ownerId) errors.push('ownerId only applies to lead audiences');
  return errors;
}

export function buildLeadWhere(filter: AudienceFilter, taggedIds?: string[]): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [];
  if (filter.status?.length) and.push({ status: { in: filter.status as Prisma.EnumLeadStatusFilter['in'] } });
  if (filter.source?.length) and.push({ source: { in: filter.source as Prisma.EnumLeadSourceFilter['in'] } });
  if (filter.serviceInterest?.length) and.push({ serviceInterest: { hasSome: filter.serviceInterest as never } });
  if (filter.ownerId) and.push({ ownerId: filter.ownerId });
  if (filter.scoreMin !== undefined) and.push({ score: { gte: filter.scoreMin } });
  if (taggedIds) and.push({ id: { in: taggedIds } });
  return and.length ? { AND: and } : {};
}

export function buildClientWhere(filter: AudienceFilter, taggedIds?: string[]): Prisma.ClientWhereInput {
  const and: Prisma.ClientWhereInput[] = [];
  if (filter.status?.length) and.push({ status: { in: filter.status as Prisma.EnumClientStatusFilter['in'] } });
  if (taggedIds) and.push({ id: { in: taggedIds } });
  return and.length ? { AND: and } : {};
}

/** Contacts must have opted in to the campaign's channel. */
export function buildContactWhere(filter: AudienceFilter, channel: CampaignChannel, taggedIds?: string[]): Prisma.ContactWhereInput {
  const and: Prisma.ContactWhereInput[] = [channel === 'email' ? { emailOptIn: true } : { whatsappOptIn: true }];
  if (filter.clientId) and.push({ clientId: filter.clientId });
  if (taggedIds) and.push({ id: { in: taggedIds } });
  return { AND: and };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Normalizes the channel address (lowercased email / E.164 phone); null when unusable. */
export function normalizeAddress(channel: CampaignChannel, raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  if (channel === 'email') return EMAIL.test(value) ? value.toLowerCase() : null;
  const e164 = toE164(value);
  return e164.length >= 11 && e164.length <= 16 ? e164 : null;
}

/** Drops unusable addresses and keeps the first recipient per address (the DB also enforces unique(campaign, address)). */
export function dedupeRecipients(channel: CampaignChannel, candidates: { address: string | null | undefined; recipient: Omit<DesiredRecipient, 'address'> }[]): DesiredRecipient[] {
  const seen = new Set<string>();
  const out: DesiredRecipient[] = [];
  for (const c of candidates) {
    const address = normalizeAddress(channel, c.address);
    if (!address || seen.has(address)) continue;
    seen.add(address);
    out.push({ ...c.recipient, address });
  }
  return out;
}
