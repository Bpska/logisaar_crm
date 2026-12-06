import { computeRetainerUsage, currentRetainerPeriod } from './retainer';

describe('computeRetainerUsage', () => {
  it('computes hours used from minutes, and remaining/percent from included hours', () => {
    expect(computeRetainerUsage(20, 600)).toEqual({ hoursIncluded: 20, hoursUsed: 10, hoursRemaining: 10, percentUsed: 50 });
  });

  it('allows going over the included hours (negative remaining, >100%)', () => {
    expect(computeRetainerUsage(10, 900)).toEqual({ hoursIncluded: 10, hoursUsed: 15, hoursRemaining: -5, percentUsed: 150 });
  });

  it('handles zero included hours without dividing by zero', () => {
    expect(computeRetainerUsage(0, 0)).toEqual({ hoursIncluded: 0, hoursUsed: 0, hoursRemaining: 0, percentUsed: 0 });
    expect(computeRetainerUsage(0, 120)).toEqual({ hoursIncluded: 0, hoursUsed: 2, hoursRemaining: -2, percentUsed: 100 });
  });

  it('rounds to 2 decimal places', () => {
    const usage = computeRetainerUsage(10, 100); // 1.6666 hours
    expect(usage.hoursUsed).toBe(1.67);
  });
});

describe('currentRetainerPeriod', () => {
  const now = new Date('2026-06-15T00:00:00Z');
  const may = { periodStart: new Date('2026-05-01T00:00:00Z'), periodEnd: new Date('2026-06-01T00:00:00Z') };
  const june = { periodStart: new Date('2026-06-01T00:00:00Z'), periodEnd: new Date('2026-07-01T00:00:00Z') };
  const july = { periodStart: new Date('2026-07-01T00:00:00Z'), periodEnd: new Date('2026-08-01T00:00:00Z') };

  it('returns the period containing now', () => {
    expect(currentRetainerPeriod([may, june, july], now)).toBe(june);
  });

  it('falls back to the most recently started period when none contains now', () => {
    expect(currentRetainerPeriod([may, july], now)).toBe(july);
  });

  it('returns null for an empty list', () => {
    expect(currentRetainerPeriod([], now)).toBeNull();
  });
});
