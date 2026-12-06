import type { LeadScoreBreakdown, LeadSource, ServiceType } from '@logisaar/shared-types';

/** Source quality (max 30): warm/inbound channels score higher than cold ones. */
export const SOURCE_POINTS: Record<LeadSource, number> = {
  referral: 30,
  website: 25,
  google_ads: 20,
  meta_ads: 18,
  linkedin: 18,
  whatsapp: 15,
  event: 15,
  cold_outreach: 8,
  other: 5,
};

export interface ScoringInput {
  source: LeadSource;
  /** INR (Decimal-ish string or number) */
  estimatedValue: string | number | null;
  email: string | null;
  phone: string | null;
  companyName: string | null;
  serviceInterest: ServiceType[];
  lastContactedAt: Date | null;
  /** Activity counts by type */
  activityCounts: Partial<Record<'call' | 'meeting' | 'email' | 'whatsapp' | 'form_submission', number>>;
}

/** Budget (max 30) by INR bands. */
export function budgetPoints(value: string | number | null): number {
  const v = value === null ? 0 : Number(value);
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v >= 500_000) return 30;
  if (v >= 200_000) return 24;
  if (v >= 100_000) return 18;
  if (v >= 50_000) return 12;
  return 6;
}

/** Engagement (max 30): 2-way touches (calls/meetings 6, email/WhatsApp 3, form 4, capped 24) + recency (<=7d 6, <=30d 3). */
export function engagementPoints(counts: ScoringInput['activityCounts'], lastContactedAt: Date | null, now: Date): number {
  const touches =
    6 * ((counts.call ?? 0) + (counts.meeting ?? 0)) + 3 * ((counts.email ?? 0) + (counts.whatsapp ?? 0)) + 4 * (counts.form_submission ?? 0);
  let recency = 0;
  if (lastContactedAt) {
    const days = (now.getTime() - lastContactedAt.getTime()) / 86_400_000;
    recency = days <= 7 ? 6 : days <= 30 ? 3 : 0;
  }
  return Math.min(24, touches) + recency;
}

/** Profile completeness (max 10). */
export function profilePoints(i: Pick<ScoringInput, 'email' | 'phone' | 'companyName' | 'serviceInterest'>): number {
  return (i.email ? 3 : 0) + (i.phone ? 3 : 0) + (i.companyName ? 2 : 0) + (i.serviceInterest.length ? 2 : 0);
}

/** Pure weighted score: source 30 + budget 30 + engagement 30 + profile 10 = 0..100. */
export function computeLeadScore(input: ScoringInput, now: Date = new Date()): LeadScoreBreakdown {
  const source = SOURCE_POINTS[input.source] ?? 0;
  const budget = budgetPoints(input.estimatedValue);
  const engagement = engagementPoints(input.activityCounts, input.lastContactedAt, now);
  const profile = profilePoints(input);
  return { score: Math.max(0, Math.min(100, source + budget + engagement + profile)), source, budget, engagement, profile };
}
