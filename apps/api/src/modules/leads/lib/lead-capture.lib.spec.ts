import { matchesConditions, nextRoundRobin } from './assignment';
import { DedupeIndex, similarity } from './dedupe';
import { mapRow, parseSpreadsheet, suggestMapping } from './import-parse';
import { googleColumnsToBag, mapInboundFields, metaFieldDataToBag } from './inbound-fields';
import { normalizePhone, parseBudgetInr, parseServices } from './normalize';
import { budgetPoints, computeLeadScore } from './scoring';

describe('dedupe matching', () => {
  const index = new DedupeIndex([
    { id: 'L1', name: 'Sandeep Rath', email: 'Sandeep@Rath.in', phone: '+91 98611 00101', companyName: 'Rath Constructions' },
    { id: 'L2', name: 'Ritu Sahoo', email: null, phone: null, companyName: 'Sahoo Textiles Pvt Ltd' },
  ]);

  it('matches email case-insensitively', () => {
    expect(index.find({ email: ' sandeep@rath.IN ' })).toEqual({ leadId: 'L1', reason: 'email', similarity: 1 });
  });

  it('matches phone on the last 10 digits regardless of formatting / +91 / leading 0', () => {
    expect(index.find({ phone: '09861100101' })).toMatchObject({ leadId: 'L1', reason: 'phone' });
    expect(index.find({ phone: '98611-00101' })).toMatchObject({ leadId: 'L1', reason: 'phone' });
    expect(normalizePhone('+91 98611 00101')).toBe('9861100101');
  });

  it('fuzzy-matches name AND company (typos, suffixes) above the threshold', () => {
    const m = index.find({ name: 'Rithu Sahoo', companyName: 'Sahoo Textiles Pvt. Ltd.' });
    expect(m).toMatchObject({ leadId: 'L2', reason: 'name_company' });
    expect(m!.similarity).toBeGreaterThanOrEqual(0.85);
  });

  it('does not match on similar name alone or different company', () => {
    expect(index.find({ name: 'Ritu Sahoo', companyName: 'Kalinga Hospital' })).toBeNull();
    expect(index.find({ name: 'Ritu Sahoo' })).toBeNull();
    expect(index.find({ email: 'someone@else.in', phone: '9000000000' })).toBeNull();
  });

  it('catches duplicates inside the same file once a row is added', () => {
    const local = new DedupeIndex();
    local.add({ id: 'new1', name: 'A', email: 'a@x.in', phone: null, companyName: null });
    expect(local.find({ email: 'A@x.in' })?.leadId).toBe('new1');
  });

  it('similarity is 1 for equal strings and 0 for empty input', () => {
    expect(similarity('Logisaar', 'logisaar')).toBe(1);
    expect(similarity('', 'x')).toBe(0);
  });
});

describe('round-robin assignment', () => {
  it('cycles through members in stable order and wraps', () => {
    const pool = ['u3', 'u1', 'u2'];
    expect(nextRoundRobin(pool, null)).toBe('u1');
    expect(nextRoundRobin(pool, 'u1')).toBe('u2');
    expect(nextRoundRobin(pool, 'u2')).toBe('u3');
    expect(nextRoundRobin(pool, 'u3')).toBe('u1');
  });

  it('continues after a removed member and handles empty pools', () => {
    expect(nextRoundRobin(['a', 'c'], 'b')).toBe('c');
    expect(nextRoundRobin(['a', 'c'], 'z')).toBe('a');
    expect(nextRoundRobin([], 'a')).toBeNull();
  });

  it('distributes evenly over many leads', () => {
    const pool = ['a', 'b', 'c'];
    const counts: Record<string, number> = { a: 0, b: 0, c: 0 };
    let last: string | null = null;
    for (let i = 0; i < 30; i++) {
      last = nextRoundRobin(pool, last);
      counts[last!]!++;
    }
    expect(counts).toEqual({ a: 10, b: 10, c: 10 });
  });

  it('evaluates rule conditions (source, service, budget)', () => {
    const lead = { source: 'website' as const, serviceInterest: ['seo' as const], estimatedValue: '250000' };
    expect(matchesConditions({}, lead)).toBe(true);
    expect(matchesConditions({ sources: ['website'], services: ['seo', 'app'], minBudget: '200000' }, lead)).toBe(true);
    expect(matchesConditions({ sources: ['referral'] }, lead)).toBe(false);
    expect(matchesConditions({ maxBudget: '100000' }, lead)).toBe(false);
    expect(matchesConditions({ minBudget: '1' }, { ...lead, estimatedValue: null })).toBe(false);
  });
});

describe('lead scoring formula', () => {
  const now = new Date('2026-11-03T10:00:00Z');
  const base = { source: 'other' as const, estimatedValue: null, email: null, phone: null, companyName: null, serviceInterest: [], lastContactedAt: null, activityCounts: {} };

  it('scores an empty cold lead low', () => {
    expect(computeLeadScore(base, now)).toEqual({ score: 5, source: 5, budget: 0, engagement: 0, profile: 0 });
  });

  it('weights source + budget + engagement + profile and caps at 100', () => {
    const hot = computeLeadScore(
      {
        source: 'referral',
        estimatedValue: '800000',
        email: 'a@b.in',
        phone: '+919000000000',
        companyName: 'X',
        serviceInterest: ['ai_agent'],
        lastContactedAt: new Date('2026-11-01T10:00:00Z'),
        activityCounts: { call: 3, meeting: 2, email: 4 },
      },
      now,
    );
    expect(hot).toEqual({ score: 100, source: 30, budget: 30, engagement: 30, profile: 10 });
  });

  it('uses INR budget bands and recency tiers', () => {
    expect([0, 10_000, 50_000, 100_000, 200_000, 500_000].map(budgetPoints)).toEqual([0, 6, 12, 18, 24, 30]);
    const r = computeLeadScore({ ...base, source: 'website', activityCounts: { email: 1 }, lastContactedAt: new Date('2026-10-10T10:00:00Z') }, now);
    expect(r.engagement).toBe(3 + 3);
    expect(r.score).toBe(25 + 6);
  });
});

describe('import parsing + field mapping', () => {
  it('parses CSV with BOM and suggests a mapping', () => {
    const csv = '﻿Full Name,Email,Mobile,Company,Service,Budget\nAsha Das,asha@x.in,98610 00001,Das Foods,"Website, SEO",2.5L\n,,,,,\n';
    const sheet = parseSpreadsheet(Buffer.from(csv), 'leads.csv');
    expect(sheet.headers).toEqual(['Full Name', 'Email', 'Mobile', 'Company', 'Service', 'Budget']);
    expect(sheet.rows).toHaveLength(1);
    const mapping = suggestMapping(sheet.headers);
    expect(mapping).toMatchObject({ name: 'Full Name', email: 'Email', phone: 'Mobile', companyName: 'Company', serviceInterest: 'Service', estimatedValue: 'Budget' });
    const res = mapRow(sheet.rows[0]!, mapping);
    expect(res).toEqual({ data: expect.objectContaining({ name: 'Asha Das', serviceInterest: ['website', 'seo'], estimatedValue: '250000.00' }) });
  });

  it('reports invalid rows instead of importing them', () => {
    expect(mapRow({ E: 'not-an-email' }, { email: 'E' })).toEqual({ error: 'invalid email "not-an-email"' });
    expect(mapRow({ N: '' }, { name: 'N' })).toEqual({ error: 'name (or company / email) is required' });
  });

  it('parses Indian budget notations and service aliases', () => {
    expect(parseBudgetInr('1,50,000')).toBe('150000.00');
    expect(parseBudgetInr('₹3 lakh')).toBe('300000.00');
    expect(parseBudgetInr('1.2 cr')).toBe('12000000.00');
    expect(parseBudgetInr('50k')).toBe('50000.00');
    expect(parseBudgetInr('n/a')).toBeNull();
    expect(parseServices('AI chatbot / mobile app')).toEqual(['ai_agent', 'app']);
  });

  it('maps website, Meta and Google payload shapes', () => {
    expect(mapInboundFields({ name: 'A', email: 'a@x.in', service_interest: 'seo', budget_inr: '75000' }, 'website')).toMatchObject({ serviceInterest: ['seo'], estimatedValue: '75000.00', source: 'website' });
    const meta = metaFieldDataToBag([{ name: 'full_name', values: ['Meta Person'] }, { name: 'phone_number', values: ['+919000000001'] }]);
    expect(mapInboundFields(meta, 'meta_ads')).toMatchObject({ name: 'Meta Person', phone: '+919000000001' });
    const google = googleColumnsToBag([{ column_id: 'FULL_NAME', string_value: 'G P' }, { column_id: 'EMAIL', string_value: 'g@p.in' }]);
    expect(mapInboundFields(google, 'google_ads')).toMatchObject({ name: 'G P', email: 'g@p.in' });
    expect(mapInboundFields({ name: 'No contact' }, 'website')).toBeNull();
  });
});
