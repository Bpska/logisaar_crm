import { SERVICE_TYPES } from '@logisaar/shared-types';
import type { LeadSource, ServiceType } from '@logisaar/shared-types';
import { LEAD_SOURCES } from '@logisaar/shared-types';

export function normalizeEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const e = v.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

/** Digits only; Indian numbers compare on their last 10 digits (+91 / 0 prefixes ignored). */
export function normalizePhone(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const digits = String(v).replace(/\D/g, '');
  if (digits.length < 8) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** Keeps the original formatting when it is a plausible phone, else null. */
export function cleanPhone(v: unknown): string | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).trim();
  return /^\+?[0-9 ()-]{6,20}$/.test(s) ? s : null;
}

const SERVICE_ALIASES: [RegExp, ServiceType][] = [
  [/\bai\b|agent|chat ?bot|automation|llm|gpt/i, 'ai_agent'],
  [/\bseo\b|search engine/i, 'seo'],
  [/digital|marketing|social|ads?\b|ppc|smm/i, 'digital_marketing'],
  [/\bapp\b|mobile|android|ios/i, 'app'],
  [/custom|software|erp|crm|saas/i, 'custom_software'],
  [/web|site|landing|e-?commerce|wordpress|shopify/i, 'website'],
];

/** "Website, SEO" / "ai_agent" / ["App"] -> ServiceType[] (unknown values dropped). */
export function parseServices(v: unknown): ServiceType[] {
  const parts = (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split(/[,;|/]+/) : []).map((p) => p.trim()).filter(Boolean);
  const out = new Set<ServiceType>();
  for (const p of parts) {
    const exact = p.toLowerCase().replace(/[\s-]+/g, '_');
    if ((SERVICE_TYPES as readonly string[]).includes(exact)) {
      out.add(exact as ServiceType);
      continue;
    }
    const hit = SERVICE_ALIASES.find(([re]) => re.test(p));
    if (hit) out.add(hit[1]);
  }
  return [...out];
}

/**
 * INR budget from free text: "150000", "1,50,000", "₹2.5L", "3 lakh", "1.2 cr", "50k".
 * Ranges ("1-2 lakh") take the lower bound. Returns a 2-dp string or null.
 */
export function parseBudgetInr(v: unknown): string | null {
  if (typeof v === 'number') return v > 0 && Number.isFinite(v) ? v.toFixed(2) : null;
  if (typeof v !== 'string') return null;
  const s = v.toLowerCase().replace(/,/g, '').replace(/inr|rs\.?|₹/g, '').trim();
  const m = /(\d+(?:\.\d+)?)\s*(k|thousand|l|lac|lakh|lakhs|cr|crore|crores|m|mn|million)?\b/.exec(s);
  if (!m?.[1]) return null;
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, l: 1e5, lac: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, mn: 1e6, million: 1e6 };
  const n = Number(m[1]) * (m[2] ? (mult[m[2]] ?? 1) : 1);
  if (!Number.isFinite(n) || n <= 0 || n >= 1e12) return null;
  return n.toFixed(2);
}

export function parseSource(v: unknown, fallback: LeadSource = 'other'): LeadSource {
  if (typeof v !== 'string') return fallback;
  const k = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((LEAD_SOURCES as readonly string[]).includes(k)) return k as LeadSource;
  if (/google|adwords|gclid/.test(k)) return 'google_ads';
  if (/facebook|instagram|meta|fb/.test(k)) return 'meta_ads';
  if (/linked/.test(k)) return 'linkedin';
  if (/refer/.test(k)) return 'referral';
  if (/web|site|form|organic/.test(k)) return 'website';
  if (/whats/.test(k)) return 'whatsapp';
  if (/event|expo|conference/.test(k)) return 'event';
  if (/cold|outreach/.test(k)) return 'cold_outreach';
  return fallback;
}

/** Lower-case key with non-alphanumerics collapsed to `_` ("Full Name" -> "full_name"). */
export function normalizeKey(k: string): string {
  return k.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}
