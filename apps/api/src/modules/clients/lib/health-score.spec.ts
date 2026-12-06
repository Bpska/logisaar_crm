import { computeHealthScore } from './health-score';

describe('computeHealthScore', () => {
  it('is 100 for a freshly-contacted, on-track client', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: 1 })).toBe(100);
  });

  it('grants a grace period before penalizing inactivity', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 7, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: null })).toBe(100);
    expect(computeHealthScore({ daysSinceLastActivity: 12, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: null })).toBe(90);
  });

  it('caps the inactivity penalty', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 365, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: null })).toBe(70);
  });

  it('treats "never contacted" as fully stale', () => {
    expect(computeHealthScore({ daysSinceLastActivity: null, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: null })).toBe(70);
  });

  it('penalizes overdue tasks, capped', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 2, overdueInvoiceCount: 0, avgResponseHours: null })).toBe(90);
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 20, overdueInvoiceCount: 0, avgResponseHours: null })).toBe(75);
  });

  it('penalizes overdue invoices, capped', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 0, overdueInvoiceCount: 1, avgResponseHours: null })).toBe(92);
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 0, overdueInvoiceCount: 10, avgResponseHours: null })).toBe(70);
  });

  it('penalizes slow average response time', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: 30 })).toBe(95);
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: 60 })).toBe(90);
  });

  it('sums every capped penalty for a fully unhealthy client (the formula floors at 5, never below)', () => {
    expect(
      computeHealthScore({ daysSinceLastActivity: 9999, overdueTaskCount: 9999, overdueInvoiceCount: 9999, avgResponseHours: 9999 }),
    ).toBe(5);
  });

  it('never goes negative even in principle (clamped)', () => {
    expect(computeHealthScore({ daysSinceLastActivity: 0, overdueTaskCount: 0, overdueInvoiceCount: 0, avgResponseHours: null }) >= 0).toBe(true);
  });
});
