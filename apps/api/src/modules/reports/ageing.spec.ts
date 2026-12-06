import { ageingBucket, buildAgeingReport } from './ageing';

describe('ageingBucket', () => {
  it('is current for not-yet-due or due today', () => {
    expect(ageingBucket(0)).toBe('current');
    expect(ageingBucket(-5)).toBe('current');
  });

  it('buckets at the boundaries', () => {
    expect(ageingBucket(1)).toBe('1-30');
    expect(ageingBucket(30)).toBe('1-30');
    expect(ageingBucket(31)).toBe('31-60');
    expect(ageingBucket(60)).toBe('31-60');
    expect(ageingBucket(61)).toBe('61-90');
    expect(ageingBucket(90)).toBe('61-90');
    expect(ageingBucket(91)).toBe('90+');
    expect(ageingBucket(400)).toBe('90+');
  });
});

describe('buildAgeingReport', () => {
  const now = new Date('2026-06-01T00:00:00Z');

  it('groups by client and sums bucket totals correctly', () => {
    const report = buildAgeingReport(
      [
        { id: 'i1', invoiceNumber: 'INV-1', clientId: 'c1', clientName: 'Acme', dueDate: new Date('2026-06-05T00:00:00Z'), balanceDue: 100 }, // not due yet -> current
        { id: 'i2', invoiceNumber: 'INV-2', clientId: 'c1', clientName: 'Acme', dueDate: new Date('2026-05-20T00:00:00Z'), balanceDue: 50 }, // 12 days -> 1-30
        { id: 'i3', invoiceNumber: 'INV-3', clientId: 'c2', clientName: 'Beta', dueDate: new Date('2026-02-01T00:00:00Z'), balanceDue: 200 }, // 120 days -> 90+
      ],
      now,
    );

    expect(report.bucketTotals).toEqual({ current: 100, '1-30': 50, '31-60': 0, '61-90': 0, '90+': 200 });
    expect(report.grandTotal).toBe(350);
    expect(report.byClient).toHaveLength(2);
    const beta = report.byClient.find((c) => c.clientId === 'c2');
    expect(beta?.total).toBe(200);
    expect(beta?.totals['90+']).toBe(200);
    const acme = report.byClient.find((c) => c.clientId === 'c1');
    expect(acme?.total).toBe(150);
  });

  it('returns an empty report for no invoices', () => {
    const report = buildAgeingReport([], now);
    expect(report.grandTotal).toBe(0);
    expect(report.byClient).toEqual([]);
  });

  it('sorts clients by total descending', () => {
    const report = buildAgeingReport(
      [
        { id: 'i1', invoiceNumber: 'INV-1', clientId: 'small', clientName: 'Small Co', dueDate: new Date('2026-01-01T00:00:00Z'), balanceDue: 10 },
        { id: 'i2', invoiceNumber: 'INV-2', clientId: 'big', clientName: 'Big Co', dueDate: new Date('2026-01-01T00:00:00Z'), balanceDue: 1000 },
      ],
      now,
    );
    expect(report.byClient.map((c) => c.clientId)).toEqual(['big', 'small']);
  });
});
