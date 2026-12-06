import type { LeadSource } from '@logisaar/shared-types';
import type { MappedLeadInput } from './import-parse';
import { cleanPhone, normalizeEmail, normalizeKey, parseBudgetInr, parseServices } from './normalize';

export interface InboundLead extends MappedLeadInput {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
}

type FieldBag = Record<string, unknown>;

/**
 * Pure: flat key/value bag from a website form / Meta field_data / Google user_column_data ->
 * lead input. Keys are matched case- and punctuation-insensitively (FULL_NAME, full name, fullName).
 */
export function mapInboundFields(bag: FieldBag, source: LeadSource): InboundLead | null {
  const norm: Record<string, string> = {};
  for (const [k, v] of Object.entries(bag)) {
    const key = normalizeKey(k.replace(/([a-z])([A-Z])/g, '$1_$2'));
    const val = Array.isArray(v) ? v.map(String).join(', ') : v === null || v === undefined ? '' : String(v);
    if (val.trim() && !(key in norm)) norm[key] = val.trim();
  }
  const pick = (...keys: string[]): string | null => {
    for (const k of keys) if (norm[k]) return norm[k]!;
    return null;
  };
  const first = pick('first_name', 'firstname', 'given_name');
  const last = pick('last_name', 'lastname', 'family_name', 'surname');
  const email = normalizeEmail(pick('email', 'email_address', 'work_email'));
  const phone = cleanPhone(pick('phone', 'phone_number', 'mobile', 'mobile_number', 'contact_number', 'tel'));
  const companyName = pick('company', 'company_name', 'business_name', 'organization', 'organisation');
  const name = pick('name', 'full_name', 'contact_name') ?? ([first, last].filter(Boolean).join(' ') || companyName || (email ? email.split('@')[0]! : null));
  if (!name || (!email && !phone)) return null;
  const website = pick('website', 'url', 'company_website');
  return {
    name: name.slice(0, 200),
    email,
    phone,
    whatsappNumber: cleanPhone(pick('whatsapp', 'whatsapp_number')),
    companyName: companyName?.slice(0, 200) ?? null,
    designation: pick('designation', 'job_title', 'title')?.slice(0, 120) ?? null,
    website: website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`).slice(0, 500) : null,
    industry: pick('industry')?.slice(0, 120) ?? null,
    city: pick('city')?.slice(0, 120) ?? null,
    state: pick('state', 'region', 'province')?.slice(0, 120) ?? null,
    source,
    serviceInterest: parseServices(pick('service_interest', 'services', 'service', 'interested_in', 'requirement')),
    estimatedValue: parseBudgetInr(pick('budget_inr', 'budget', 'estimated_budget', 'project_budget')),
    notes: pick('message', 'comments', 'comment', 'notes', 'requirement_details', 'description')?.slice(0, 5000) ?? null,
    utmSource: pick('utm_source')?.slice(0, 200) ?? null,
    utmMedium: pick('utm_medium')?.slice(0, 200) ?? null,
    utmCampaign: pick('utm_campaign', 'campaign_name', 'campaign')?.slice(0, 200) ?? null,
    utmTerm: pick('utm_term', 'keyword')?.slice(0, 200) ?? null,
    utmContent: pick('utm_content', 'ad_name')?.slice(0, 200) ?? null,
  };
}

/** Meta Lead Ads `field_data: [{ name, values: [] }]` -> bag. */
export function metaFieldDataToBag(fieldData: unknown): FieldBag {
  const bag: FieldBag = {};
  if (!Array.isArray(fieldData)) return bag;
  for (const f of fieldData as { name?: unknown; values?: unknown }[]) {
    if (typeof f?.name === 'string') bag[f.name] = Array.isArray(f.values) ? f.values.join(', ') : f.values;
  }
  return bag;
}

/** Google Lead Form `user_column_data: [{ column_id, column_name?, string_value }]` -> bag. */
export function googleColumnsToBag(columns: unknown): FieldBag {
  const bag: FieldBag = {};
  if (!Array.isArray(columns)) return bag;
  for (const c of columns as { column_id?: unknown; column_name?: unknown; string_value?: unknown }[]) {
    const key = typeof c?.column_id === 'string' ? c.column_id : typeof c?.column_name === 'string' ? c.column_name : null;
    if (key) bag[key] = c.string_value;
    if (typeof c?.column_name === 'string' && typeof c?.column_id === 'string') bag[c.column_name] ??= c.string_value;
  }
  // Google's column ids: FULL_NAME, EMAIL, PHONE_NUMBER, COMPANY_NAME, CITY, ... are already covered.
  if (bag.WORK_EMAIL && !bag.EMAIL) bag.EMAIL = bag.WORK_EMAIL;
  if (bag.WORK_PHONE && !bag.PHONE_NUMBER) bag.PHONE_NUMBER = bag.WORK_PHONE;
  return bag;
}
