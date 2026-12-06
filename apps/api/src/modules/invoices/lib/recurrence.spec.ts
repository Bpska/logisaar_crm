import { addMonthsUtc, nextRunDate } from './recurrence';

describe('nextRunDate', () => {
  const d = (s: string) => new Date(s);
  it('weekly', () => expect(nextRunDate(d('2026-11-03T09:00:00Z'), 'weekly', 2).toISOString()).toBe('2026-11-17T09:00:00.000Z'));
  it('monthly / quarterly / half-yearly / yearly', () => {
    expect(nextRunDate(d('2026-11-03T09:00:00Z'), 'monthly').toISOString()).toBe('2026-12-03T09:00:00.000Z');
    expect(nextRunDate(d('2026-11-03T09:00:00Z'), 'quarterly').toISOString()).toBe('2027-02-03T09:00:00.000Z');
    expect(nextRunDate(d('2026-11-03T09:00:00Z'), 'half_yearly').toISOString()).toBe('2027-05-03T09:00:00.000Z');
    expect(nextRunDate(d('2026-11-03T09:00:00Z'), 'yearly').toISOString()).toBe('2027-11-03T09:00:00.000Z');
  });
  it('clamps to month end', () => {
    expect(addMonthsUtc(d('2027-01-31T00:00:00Z'), 1).toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(addMonthsUtc(d('2028-01-31T00:00:00Z'), 1).toISOString()).toBe('2028-02-29T00:00:00.000Z');
  });
});
