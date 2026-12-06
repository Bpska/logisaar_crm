import { buildCampaignFilters, deriveCounters } from './campaigns.service';
import type { ListCampaignsQueryDto } from './dto/campaign.dto';
import { buildContactWhere, buildLeadWhere, dedupeRecipients, normalizeAddress, validateAudienceFilter } from './lib/audience';

describe('deriveCounters', () => {
  it('counts cumulatively: read implies delivered implies sent', () => {
    expect(deriveCounters({ pending: 2, sent: 3, delivered: 2, read: 1, failed: 1, bounced: 1 })).toEqual({
      totalRecipients: 10,
      sentCount: 6,
      deliveredCount: 3,
      readCount: 1,
      failedCount: 2,
      pending: 2,
    });
  });
  it('is all zero for an empty campaign', () => {
    expect(deriveCounters({})).toMatchObject({ totalRecipients: 0, sentCount: 0, pending: 0 });
  });
});

describe('audience helpers', () => {
  it('normalizes email and phone addresses and drops junk', () => {
    expect(normalizeAddress('email', ' Asha@Example.COM ')).toBe('asha@example.com');
    expect(normalizeAddress('email', 'not-an-email')).toBeNull();
    expect(normalizeAddress('whatsapp', '94370 00111')).toBe('+919437000111');
    expect(normalizeAddress('whatsapp', '+91 94370 00111')).toBe('+919437000111');
    expect(normalizeAddress('whatsapp', '12')).toBeNull();
    expect(normalizeAddress('email', null)).toBeNull();
  });
  it('dedupes by normalized address, keeping the first', () => {
    const r = (name: string) => ({ leadId: null, contactId: null, clientId: null, name, variables: {} });
    const out = dedupeRecipients('email', [
      { address: 'a@x.com', recipient: r('first') },
      { address: 'A@X.com', recipient: r('dupe') },
      { address: null, recipient: r('none') },
      { address: 'b@x.com', recipient: r('second') },
    ]);
    expect(out.map((o) => o.name)).toEqual(['first', 'second']);
  });
  it('validates filters per entity', () => {
    expect(validateAudienceFilter({ entity: 'lead', status: ['new'], source: ['website'] })).toEqual([]);
    expect(validateAudienceFilter({ entity: 'lead', status: ['bogus'] }).join()).toMatch(/invalid values/);
    expect(validateAudienceFilter({ entity: 'client', status: ['active'] })).toEqual([]);
    expect(validateAudienceFilter({ entity: 'client', source: ['website'] }).join()).toMatch(/only apply to lead/);
    expect(validateAudienceFilter({ entity: 'contact', status: ['new'] }).join()).toMatch(/contact audiences/);
  });
  it('builds lead and contact filters (contacts must have opted in to the channel)', () => {
    expect(buildLeadWhere({ entity: 'lead', status: ['new'], serviceInterest: ['seo'], scoreMin: 40 }, ['id1'])).toEqual({
      AND: [{ status: { in: ['new'] } }, { serviceInterest: { hasSome: ['seo'] } }, { score: { gte: 40 } }, { id: { in: ['id1'] } }],
    });
    expect(buildLeadWhere({ entity: 'lead' })).toEqual({});
    expect(buildContactWhere({ entity: 'contact' }, 'email')).toEqual({ AND: [{ emailOptIn: true }] });
    expect(buildContactWhere({ entity: 'contact', clientId: 'c1' }, 'whatsapp')).toEqual({ AND: [{ whatsappOptIn: true }, { clientId: 'c1' }] });
  });
  it('builds list filters', () => {
    const q = { q: 'diwali', status: ['draft'], channel: ['email'] } as unknown as ListCampaignsQueryDto;
    expect(buildCampaignFilters(q)).toEqual({
      AND: [{ OR: [{ name: { contains: 'diwali', mode: 'insensitive' } }, { description: { contains: 'diwali', mode: 'insensitive' } }] }, { status: { in: ['draft'] } }, { channel: { in: ['email'] } }],
    });
  });
});
