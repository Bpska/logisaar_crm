import { financialYear, formatInvoiceNumber, invoiceNumberStem } from './invoice-number';

describe('financialYear (Indian FY, Apr-Mar, evaluated in IST)', () => {
  it('March belongs to the FY that started the previous April', () => {
    expect(financialYear(new Date('2027-03-15T10:00:00Z')).label).toBe('2026-27');
    expect(financialYear(new Date('2026-01-01T00:00:00Z')).label).toBe('2025-26');
  });

  it('April starts a new FY', () => {
    expect(financialYear(new Date('2026-04-15T10:00:00Z')).label).toBe('2026-27');
    expect(financialYear(new Date('2026-11-03T10:00:00Z')).startYear).toBe(2026);
  });

  it('flips exactly at midnight IST on 1 April (18:30 UTC on 31 March)', () => {
    expect(financialYear(new Date('2026-03-31T18:29:59Z')).label).toBe('2025-26');
    expect(financialYear(new Date('2026-03-31T18:30:00Z')).label).toBe('2026-27');
  });

  it('handles the century wrap in the short year', () => {
    expect(financialYear(new Date('2099-06-01T00:00:00Z')).label).toBe('2099-00');
  });
});

describe('invoice number format', () => {
  it('formats prefix/FY/zero-padded sequence', () => {
    expect(formatInvoiceNumber('LT', new Date('2026-11-03T00:00:00Z'), 1)).toBe('LT/2026-27/0001');
    expect(formatInvoiceNumber('LT', new Date('2027-03-31T00:00:00Z'), 42)).toBe('LT/2026-27/0042');
    expect(formatInvoiceNumber('LT', new Date('2027-04-01T00:00:00Z'), 1)).toBe('LT/2027-28/0001');
  });

  it('keeps growing past 4 digits', () => {
    expect(formatInvoiceNumber('INV', new Date('2026-05-01T00:00:00Z'), 12345)).toBe('INV/2026-27/12345');
  });

  it('exposes the stem used for the per-FY sequence lookup', () => {
    expect(invoiceNumberStem('LT', new Date('2027-03-31T10:00:00Z'))).toBe('LT/2026-27/');
  });
});
