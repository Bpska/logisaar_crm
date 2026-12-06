const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Indian financial year (Apr-Mar) of an instant, evaluated in IST. Returns e.g. `{ startYear: 2026, label: '2026-27' }`. */
export function financialYear(date: Date): { startYear: number; label: string } {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const month = ist.getUTCMonth(); // 0 = Jan
  const startYear = month >= 3 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return { startYear, label: `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}` };
}

/** `LT/2026-27/` -- the sequence-less stem that every number of that org+FY starts with. */
export function invoiceNumberStem(prefix: string, date: Date): string {
  return `${prefix}/${financialYear(date).label}/`;
}

export function formatInvoiceNumber(prefix: string, date: Date, sequence: number): string {
  return `${invoiceNumberStem(prefix, date)}${String(sequence).padStart(4, '0')}`;
}
