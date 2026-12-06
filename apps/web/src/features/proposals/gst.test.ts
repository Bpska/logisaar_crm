import { describe, expect, it } from 'vitest';
import { computeLine, computeTotals, isInterState } from './gst';

// Same fixture as the API unit test (apps/api/src/modules/proposals/proposals.totals.spec.ts).
const lines = [
  { quantity: 1, unitPrice: '100000', discount: '10000', taxRate: 18 },
  { quantity: 3, unitPrice: '15000.50', taxRate: 18 },
  { quantity: 2, unitPrice: '999.99', taxRate: 5 },
];

describe('proposal GST line calc', () => {
  it('intra-state: CGST + SGST at half the rate each, rounded per line', () => {
    const t = computeTotals(lines, false);
    expect(t.subtotal).toBe(147001.48);
    expect(t.discountTotal).toBe(10000);
    expect(t.cgstTotal).toBe(12200.14);
    expect(t.sgstTotal).toBe(12200.14);
    expect(t.igstTotal).toBe(0);
    expect(t.total).toBe(161401.76);
  });

  it('inter-state: IGST at the full rate', () => {
    const t = computeTotals(lines, true);
    expect(t.igstTotal).toBe(24400.27);
    expect(t.cgstTotal + t.sgstTotal).toBe(0);
    expect(t.total).toBe(161401.75);
  });

  it('caps discounts at the line amount and ignores junk input', () => {
    expect(computeLine({ quantity: 1, unitPrice: 500, discount: 900, taxRate: 18 }, false)).toMatchObject({ discount: 500, taxable: 0, cgst: 0, total: 0 });
    expect(computeLine({ quantity: 'abc', unitPrice: '', taxRate: null }, false).total).toBe(0);
  });

  it('decides intra vs inter from state codes', () => {
    expect(isInterState('21', '21')).toBe(false);
    expect(isInterState('21', '29-Karnataka')).toBe(true);
    expect(isInterState('21', null)).toBe(false);
    expect(isInterState(null, '29')).toBe(false);
  });
});
