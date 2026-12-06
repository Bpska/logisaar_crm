import type { Prisma } from '@prisma/client';
import { computeLine, computeTotals } from './proposals.totals';

const s = (d: Prisma.Decimal) => d.toFixed(2);

describe('proposal GST totals', () => {
  const lines = [
    { quantity: 1, unitPrice: '100000', discount: '10000', taxRate: 18 }, // taxable 90,000
    { quantity: 3, unitPrice: '15000.50', taxRate: 18 }, // taxable 45,001.50
    { quantity: 2, unitPrice: '999.99', taxRate: 5 }, // taxable 1,999.98
  ];

  it('intra-state: splits each line rate into CGST + SGST (half each), no IGST', () => {
    const t = computeTotals(lines, { isInterState: false });
    expect(s(t.subtotal)).toBe('147001.48');
    expect(s(t.discountTotal)).toBe('10000.00');
    // 90000*9% = 8100 ; 45001.50*9% = 4050.135 -> 4050.14 ; 1999.98*2.5% = 49.9995 -> 50.00
    expect(s(t.cgstTotal)).toBe('12200.14');
    expect(s(t.sgstTotal)).toBe('12200.14');
    expect(s(t.igstTotal)).toBe('0.00');
    expect(s(t.taxTotal)).toBe('24400.28');
    expect(s(t.total)).toBe('161401.76');
  });

  it('inter-state: charges the full rate as IGST, no CGST/SGST', () => {
    const t = computeTotals(lines, { isInterState: true });
    // 16200 + 8100.27 + 100.00
    expect(s(t.igstTotal)).toBe('24400.27');
    expect(s(t.cgstTotal)).toBe('0.00');
    expect(s(t.sgstTotal)).toBe('0.00');
    expect(s(t.total)).toBe('161401.75');
  });

  it('total = subtotal - discount + tax for both regimes', () => {
    for (const isInterState of [false, true]) {
      const t = computeTotals(lines, { isInterState });
      expect(s(t.total)).toBe(s(t.subtotal.sub(t.discountTotal).add(t.taxTotal)));
      expect(s(t.taxTotal)).toBe(s(t.cgstTotal.add(t.sgstTotal).add(t.igstTotal)));
    }
  });

  it('caps a discount larger than the line at the gross amount (no negative tax)', () => {
    const l = computeLine({ quantity: 1, unitPrice: '500', discount: '900', taxRate: 18 });
    expect(s(l.discount)).toBe('500.00');
    expect(s(l.amount)).toBe('0.00');
    expect(s(l.tax)).toBe('0.00');
  });

  it('defaults to intra-state and handles an empty proposal', () => {
    expect(s(computeLine({ quantity: 2, unitPrice: '1000', taxRate: 18 }).cgst)).toBe('180.00');
    const empty = computeTotals([]);
    expect(s(empty.total)).toBe('0.00');
  });
});
