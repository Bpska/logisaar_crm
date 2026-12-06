import { Prisma } from '@prisma/client';
import { applyCreditNote, formatCreditNoteNumber } from './credit-note';

const d = (s: string) => new Prisma.Decimal(s);

describe('applyCreditNote', () => {
  const invoice = { total: d('1000.00'), amountPaid: d('400.00'), balanceDue: d('600.00') };

  it('reduces balanceDue and increases amountPaid by the credit amount', () => {
    const result = applyCreditNote(invoice, d('100.00'));
    expect(result.balanceDue.toFixed(2)).toBe('500.00');
    expect(result.amountPaid.toFixed(2)).toBe('500.00');
  });

  it('allows a credit note that exactly zeroes the balance', () => {
    const result = applyCreditNote(invoice, d('600.00'));
    expect(result.balanceDue.toFixed(2)).toBe('0.00');
    expect(result.amountPaid.toFixed(2)).toBe('1000.00');
  });

  it('rejects an amount greater than the balance due', () => {
    expect(() => applyCreditNote(invoice, d('600.01'))).toThrow(/exceeds the balance due/);
  });

  it('rejects a zero or negative amount', () => {
    expect(() => applyCreditNote(invoice, d('0'))).toThrow(/greater than 0/);
    expect(() => applyCreditNote(invoice, d('-10'))).toThrow(/greater than 0/);
  });
});

describe('formatCreditNoteNumber', () => {
  it('pads the sequence to 4 digits', () => {
    expect(formatCreditNoteNumber('LT', 7)).toBe('CN-LT-0007');
    expect(formatCreditNoteNumber('LT', 12345)).toBe('CN-LT-12345');
  });
});
