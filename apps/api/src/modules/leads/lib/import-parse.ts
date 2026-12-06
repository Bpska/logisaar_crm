import { LEAD_IMPORT_FIELDS } from '@logisaar/shared-types';
import type { LeadImportField, LeadSource, ServiceType } from '@logisaar/shared-types';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import { cleanPhone, normalizeEmail, normalizeKey, parseBudgetInr, parseServices, parseSource } from './normalize';

export const MAX_IMPORT_ROWS = 5000;

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
}

/** CSV (papaparse) or XLSX/XLS (SheetJS, first sheet). Every cell becomes a trimmed string. */
export function parseSpreadsheet(buffer: Buffer, fileName: string): ParsedSheet {
  const isExcel = /\.(xlsx|xls|xlsm)$/i.test(fileName);
  let records: Record<string, unknown>[];
  let headers: string[];
  if (isExcel) {
    const wb = XLSX.read(buffer, { type: 'buffer', cellDates: false });
    const sheetName = wb.SheetNames[0];
    if (!sheetName) return { headers: [], rows: [] };
    const sheet = wb.Sheets[sheetName]!;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', raw: false, blankrows: false });
    headers = (matrix[0] ?? []).map((h) => String(h).trim());
    records = matrix.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])));
  } else {
    const text = buffer.toString('utf8').replace(/^﻿/, '');
    const res = Papa.parse<Record<string, unknown>>(text, { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
    headers = (res.meta.fields ?? []).filter(Boolean);
    records = res.data;
  }
  headers = headers.filter((h) => h.length > 0);
  const rows = records
    .map((r) => Object.fromEntries(headers.map((h) => [h, String(r[h] ?? '').trim()])))
    .filter((r) => Object.values(r).some((v) => v !== ''));
  return { headers, rows };
}

const HEADER_ALIASES: Record<LeadImportField, string[]> = {
  name: ['name', 'full_name', 'contact_name', 'lead_name', 'contact', 'person'],
  email: ['email', 'email_address', 'e_mail', 'mail'],
  phone: ['phone', 'phone_number', 'mobile', 'mobile_number', 'contact_number', 'tel', 'telephone'],
  whatsappNumber: ['whatsapp', 'whatsapp_number', 'wa_number'],
  companyName: ['company', 'company_name', 'organization', 'organisation', 'business', 'business_name', 'firm'],
  designation: ['designation', 'title', 'job_title', 'position', 'role'],
  website: ['website', 'url', 'site', 'web'],
  industry: ['industry', 'sector', 'vertical'],
  city: ['city', 'town', 'location'],
  state: ['state', 'region', 'province'],
  source: ['source', 'lead_source', 'channel'],
  serviceInterest: ['service', 'services', 'service_interest', 'interest', 'interested_in', 'requirement'],
  estimatedValue: ['budget', 'budget_inr', 'estimated_value', 'value', 'deal_value', 'amount'],
  notes: ['notes', 'note', 'comments', 'comment', 'message', 'remarks', 'description'],
};

/** Header -> lead field guesses (exact alias match on normalised header). */
export function suggestMapping(headers: string[]): Partial<Record<LeadImportField, string>> {
  const out: Partial<Record<LeadImportField, string>> = {};
  const used = new Set<string>();
  for (const field of LEAD_IMPORT_FIELDS) {
    const aliases = HEADER_ALIASES[field];
    const hit = headers.find((h) => !used.has(h) && aliases.includes(normalizeKey(h)));
    if (hit) {
      out[field] = hit;
      used.add(hit);
    }
  }
  // "First name" + "Last name" sheets: fall back to the first name column for `name`.
  if (!out.name) {
    const first = headers.find((h) => ['first_name', 'firstname', 'given_name'].includes(normalizeKey(h)));
    if (first) out.name = first;
  }
  return out;
}

export interface MappedLeadInput {
  name: string;
  email: string | null;
  phone: string | null;
  whatsappNumber: string | null;
  companyName: string | null;
  designation: string | null;
  website: string | null;
  industry: string | null;
  city: string | null;
  state: string | null;
  source: LeadSource;
  serviceInterest: ServiceType[];
  estimatedValue: string | null;
  notes: string | null;
}

/** Pure: one sheet row + mapping -> validated lead input, or an error message. */
export function mapRow(
  row: Record<string, string>,
  mapping: Partial<Record<LeadImportField, string>>,
  defaults: { source?: LeadSource } = {},
): { data: MappedLeadInput } | { error: string } {
  const get = (f: LeadImportField): string => {
    const col = mapping[f];
    return col ? (row[col] ?? '').trim() : '';
  };
  const lastName = Object.entries(row).find(([k]) => ['last_name', 'lastname', 'surname'].includes(normalizeKey(k)))?.[1] ?? '';
  const rawEmail = get('email');
  const email = rawEmail ? normalizeEmail(rawEmail) : null;
  if (rawEmail && !email) return { error: `invalid email "${rawEmail}"` };
  const rawPhone = get('phone');
  const phone = rawPhone ? cleanPhone(rawPhone) : null;
  if (rawPhone && !phone) return { error: `invalid phone "${rawPhone}"` };
  const companyName = get('companyName') || null;
  let name = get('name');
  if (name && lastName && mapping.name && /first/i.test(mapping.name)) name = `${name} ${lastName}`;
  name = name || companyName || (email ? email.split('@')[0]! : '');
  if (!name) return { error: 'name (or company / email) is required' };
  const website = get('website');
  const rawBudget = get('estimatedValue');
  const estimatedValue = rawBudget ? parseBudgetInr(rawBudget) : null;
  if (rawBudget && !estimatedValue) return { error: `invalid budget "${rawBudget}"` };
  return {
    data: {
      name: name.slice(0, 200),
      email,
      phone,
      whatsappNumber: cleanPhone(get('whatsappNumber')),
      companyName: companyName?.slice(0, 200) ?? null,
      designation: get('designation').slice(0, 120) || null,
      website: website ? (/^https?:\/\//i.test(website) ? website : `https://${website}`).slice(0, 500) : null,
      industry: get('industry').slice(0, 120) || null,
      city: get('city').slice(0, 120) || null,
      state: get('state').slice(0, 120) || null,
      source: get('source') ? parseSource(get('source'), defaults.source ?? 'other') : (defaults.source ?? 'other'),
      serviceInterest: parseServices(get('serviceInterest')),
      estimatedValue,
      notes: get('notes').slice(0, 5000) || null,
    },
  };
}
