export const AGEING_BUCKETS = ['current', '1-30', '31-60', '61-90', '90+'] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];

/** Pure: which bucket a given "days overdue" value falls into. <= 0 means not yet due ("current"). */
export function ageingBucket(daysOverdue: number): AgeingBucket {
  if (daysOverdue <= 0) return 'current';
  if (daysOverdue <= 30) return '1-30';
  if (daysOverdue <= 60) return '31-60';
  if (daysOverdue <= 90) return '61-90';
  return '90+';
}

export interface AgeingInvoice {
  id: string;
  invoiceNumber: string;
  clientId: string;
  clientName: string;
  dueDate: Date;
  balanceDue: number;
}

export interface AgeingClientRow {
  clientId: string;
  clientName: string;
  totals: Record<AgeingBucket, number>;
  total: number;
  invoices: (AgeingInvoice & { bucket: AgeingBucket; daysOverdue: number })[];
}

export interface AgeingReport {
  asOf: string;
  bucketTotals: Record<AgeingBucket, number>;
  grandTotal: number;
  byClient: AgeingClientRow[];
}

/** Pure: buckets outstanding invoices by days overdue, grouped by client. */
export function buildAgeingReport(invoices: readonly AgeingInvoice[], now: Date = new Date()): AgeingReport {
  const bucketTotals: Record<AgeingBucket, number> = { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
  const byClient = new Map<string, AgeingClientRow>();

  for (const inv of invoices) {
    const daysOverdue = Math.floor((now.getTime() - inv.dueDate.getTime()) / 86_400_000);
    const bucket = ageingBucket(daysOverdue);
    bucketTotals[bucket] = round2(bucketTotals[bucket] + inv.balanceDue);

    let row = byClient.get(inv.clientId);
    if (!row) {
      row = { clientId: inv.clientId, clientName: inv.clientName, totals: { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }, total: 0, invoices: [] };
      byClient.set(inv.clientId, row);
    }
    row.totals[bucket] = round2(row.totals[bucket] + inv.balanceDue);
    row.total = round2(row.total + inv.balanceDue);
    row.invoices.push({ ...inv, bucket, daysOverdue });
  }

  const grandTotal = round2(Object.values(bucketTotals).reduce((a, b) => a + b, 0));
  return {
    asOf: now.toISOString(),
    bucketTotals,
    grandTotal,
    byClient: [...byClient.values()].sort((a, b) => b.total - a.total || a.clientName.localeCompare(b.clientName)),
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
