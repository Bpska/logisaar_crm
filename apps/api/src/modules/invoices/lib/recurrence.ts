import type { BillingFrequency } from '@prisma/client';

const MONTHS: Record<Exclude<BillingFrequency, 'weekly'>, number> = { monthly: 1, quarterly: 3, half_yearly: 6, yearly: 12 };

/** Adds calendar months in UTC, clamping to the last day of the target month (31 Jan + 1 month = 28/29 Feb). */
export function addMonthsUtc(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/** Next scheduled run after `from` for a recurring invoice. */
export function nextRunDate(from: Date, frequency: BillingFrequency, intervalCount = 1): Date {
  const n = Math.max(1, intervalCount);
  if (frequency === 'weekly') return new Date(from.getTime() + n * 7 * 24 * 60 * 60 * 1000);
  return addMonthsUtc(from, MONTHS[frequency] * n);
}
