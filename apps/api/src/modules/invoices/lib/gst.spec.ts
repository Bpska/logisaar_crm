import { Prisma } from '@prisma/client';
import { computeGst, isInterStateSupply, placeOfSupplyLabel, round2, stateCodeFrom } from './gst';
import { buildInvoiceParts } from './build-invoice';

const D = (v: string) => new Prisma.Decimal(v);

describe('isInterStateSupply', () => {
  it('same state code -> intra-state', () => expect(isInterStateSupply('21', '21')).toBe(false));
  it('different state code -> inter-state', () => expect(isInterStateSupply('21', '29')).toBe(true));
  it('unknown state on either side is treated as intra-state', () => {
    expect(isInterStateSupply(null, '29')).toBe(false);
    expect(isInterStateSupply('21', undefined)).toBe(false);
  });
});

describe('computeGst', () => {
  it('intra-state: splits the rate into equal CGST and SGST, no IGST', () => {
    const r = computeGst([{ quantity: 1, unitPrice: '100000', taxRate: 18 }], { isInterState: false });
    expect(r.lines[0]).toMatchObject({ cgstAmount: D('9000'), sgstAmount: D('9000'), igstAmount: D('0'), total: D('118000') });
    expect(r.subtotal.toFixed(2)).toBe('100000.00');
    expect(r.cgstTotal.toFixed(2)).toBe('9000.00');
    expect(r.sgstTotal.toFixed(2)).toBe('9000.00');
    expect(r.igstTotal.toFixed(2)).toBe('0.00');
    expect(r.taxTotal.toFixed(2)).toBe('18000.00');
    expect(r.total.toFixed(2)).toBe('118000.00');
  });

  it('inter-state: charges IGST only', () => {
    const r = computeGst([{ quantity: 1, unitPrice: '100000', taxRate: 18 }], { isInterState: true });
    expect(r.cgstTotal.toFixed(2)).toBe('0.00');
    expect(r.sgstTotal.toFixed(2)).toBe('0.00');
    expect(r.igstTotal.toFixed(2)).toBe('18000.00');
    expect(r.total.toFixed(2)).toBe('118000.00');
  });

  it('handles several lines with different rates and per-line discounts', () => {
    const r = computeGst(
      [
        { quantity: 2, unitPrice: '5000', taxRate: 18 }, // 10000 -> 1800
        { quantity: 1, unitPrice: '1000', discount: '100', taxRate: 12 }, // 900 -> 108
        { quantity: 3, unitPrice: '200', taxRate: 5 }, // 600 -> 30
        { quantity: 1, unitPrice: '500', taxRate: 0 }, // 500 -> 0
      ],
      { isInterState: false },
    );
    expect(r.subtotal.toFixed(2)).toBe('12000.00');
    expect(r.discountTotal.toFixed(2)).toBe('100.00');
    expect(r.cgstTotal.toFixed(2)).toBe('969.00');
    expect(r.sgstTotal.toFixed(2)).toBe('969.00');
    expect(r.taxTotal.toFixed(2)).toBe('1938.00');
    expect(r.total.toFixed(2)).toBe('13938.00');
    expect(r.lines.map((l) => l.taxRate.toString())).toEqual(['18', '12', '5', '0']);
    // the invoice total always equals the sum of its line totals
    expect(r.lines.reduce((a, l) => a.plus(l.total), D('0')).equals(r.total)).toBe(true);
  });

  it('rounds half-up to 2 decimals without float error', () => {
    // 0.1 + 0.2 style traps: 3 x 33.335 = 100.005 -> 100.01 (float math would give 100.00)
    const r = computeGst([{ quantity: 3, unitPrice: '33.335', taxRate: 18 }], { isInterState: true });
    expect(r.lines[0]!.taxableAmount.toFixed(2)).toBe('100.01');
    expect(r.igstTotal.toFixed(2)).toBe('18.00'); // 100.01 * 0.18 = 18.0018
    expect(round2('1.005').toFixed(2)).toBe('1.01');
    expect(round2('2.675').toFixed(2)).toBe('2.68');
  });

  it('rounds the CGST/SGST halves per line and keeps them equal', () => {
    // taxable 99.99 @ 5% -> 4.9995 total tax; each half = 2.49975 -> 2.50
    const r = computeGst([{ quantity: 1, unitPrice: '99.99', taxRate: 5 }], { isInterState: false });
    expect(r.lines[0]!.cgstAmount.toFixed(2)).toBe('2.50');
    expect(r.lines[0]!.sgstAmount.toFixed(2)).toBe('2.50');
    expect(r.lines[0]!.total.toFixed(2)).toBe('104.99');
  });

  it('rejects negative values and discounts larger than the line', () => {
    expect(() => computeGst([{ quantity: 1, unitPrice: '100', taxRate: -1 }], { isInterState: false })).toThrow(RangeError);
    expect(() => computeGst([{ quantity: 1, unitPrice: '100', discount: '101', taxRate: 18 }], { isInterState: false })).toThrow(RangeError);
  });

  it('empty invoice totals to zero', () => {
    const r = computeGst([], { isInterState: false });
    expect(r.total.toFixed(2)).toBe('0.00');
  });
});

describe('place of supply helpers', () => {
  it('parses state codes from labels', () => {
    expect(stateCodeFrom('21-Odisha')).toBe('21');
    expect(stateCodeFrom('29')).toBe('29');
    expect(stateCodeFrom('Odisha')).toBeNull();
    expect(stateCodeFrom(null)).toBeNull();
  });
  it('renders labels', () => {
    expect(placeOfSupplyLabel('29')).toBe('29-Karnataka');
    expect(placeOfSupplyLabel(null)).toBeNull();
  });
});

describe('buildInvoiceParts', () => {
  const org = { stateCode: '21', gstin: '21AAACL1234A1Z5' };
  const client = (stateCode: string | null, placeOfSupply: string | null = null) => ({
    name: 'Client', gstin: '29AAJCL3456M1Z7', stateCode, placeOfSupply, billingAddress: 'Somewhere',
  });
  const items = [{ description: 'Dev', unitPrice: '100000' }];

  it('uses the client state when no override is given', () => {
    expect(buildInvoiceParts(org, client('21'), items).isInterState).toBe(false);
    const inter = buildInvoiceParts(org, client('29'), items);
    expect(inter.isInterState).toBe(true);
    expect(inter.placeOfSupply).toBe('29-Karnataka');
    expect(inter.totals.igstTotal.toFixed(2)).toBe('18000.00');
  });

  it('prefers the client place of supply over the registered state, and an explicit override over both', () => {
    expect(buildInvoiceParts(org, client('21', '29-Karnataka'), items).isInterState).toBe(true);
    expect(buildInvoiceParts(org, client('29'), items, '21').isInterState).toBe(false);
  });

  it('snapshots supplier and buyer details and defaults qty 1 / rate 18', () => {
    const p = buildInvoiceParts(org, client('21'), items);
    expect(p.supplierGstin).toBe('21AAACL1234A1Z5');
    expect(p.billingGstin).toBe('29AAJCL3456M1Z7');
    expect(p.items[0]).toMatchObject({ position: 0 });
    expect(p.items[0]!.taxRate?.toString()).toBe('18');
  });

  it('rejects zero quantity and over-discounting with a 400', () => {
    expect(() => buildInvoiceParts(org, client('21'), [{ description: 'x', unitPrice: '10', quantity: '0' }])).toThrow('quantity');
    expect(() => buildInvoiceParts(org, client('21'), [{ description: 'x', unitPrice: '10', discount: '11' }])).toThrow('discount');
  });
});
