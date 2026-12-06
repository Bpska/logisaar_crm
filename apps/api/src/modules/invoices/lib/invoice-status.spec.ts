import { Prisma } from '@prisma/client';
import { applyPayment, assertTransition } from './invoice-status';

const D = (v: string) => new Prisma.Decimal(v);

describe('applyPayment', () => {
  const sent = { status: 'sent' as const, total: D('1000'), amountPaid: D('0') };

  it('sent -> partially_paid on a part payment', () => {
    const r = applyPayment(sent, D('400'));
    expect(r).toMatchObject({ status: 'partially_paid', paid: false });
    expect(r.amountPaid.toFixed(2)).toBe('400.00');
    expect(r.balanceDue.toFixed(2)).toBe('600.00');
  });

  it('partially_paid -> paid when the balance reaches zero', () => {
    const r = applyPayment({ status: 'partially_paid', total: D('1000'), amountPaid: D('400') }, D('600'));
    expect(r).toMatchObject({ status: 'paid', paid: true });
    expect(r.balanceDue.toFixed(2)).toBe('0.00');
  });

  it('TDS settles the invoice like cash (cash + TDS = total)', () => {
    const r = applyPayment(sent, D('900').plus(D('100')));
    expect(r.status).toBe('paid');
  });

  it('an overdue invoice stays overdue until fully paid', () => {
    expect(applyPayment({ status: 'overdue', total: D('1000'), amountPaid: D('0') }, D('100')).status).toBe('overdue');
    expect(applyPayment({ status: 'overdue', total: D('1000'), amountPaid: D('900') }, D('100')).status).toBe('paid');
  });
});

describe('assertTransition', () => {
  it('allows the documented lifecycle', () => {
    expect(() => assertTransition('draft', 'sent')).not.toThrow();
    expect(() => assertTransition('sent', 'paid')).not.toThrow();
    expect(() => assertTransition('sent', 'partially_paid')).not.toThrow();
    expect(() => assertTransition('partially_paid', 'overdue')).not.toThrow();
    expect(() => assertTransition('draft', 'void')).not.toThrow();
  });
  it('rejects illegal moves', () => {
    expect(() => assertTransition('paid', 'void')).toThrow();
    expect(() => assertTransition('void', 'sent')).toThrow();
    expect(() => assertTransition('draft', 'paid')).toThrow();
    expect(() => assertTransition('sent', 'draft')).toThrow();
  });
});
