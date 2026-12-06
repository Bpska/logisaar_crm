import { Prisma } from '@prisma/client';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** Pure: a valid IANA zone, falling back to the product default. */
export function safeTimezone(tz: string | null | undefined): string {
  if (!tz) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/** Pure: `YYYY-MM` of an instant in the given timezone. */
export function monthKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit' }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

/** Pure: the last `count` month keys ending with the current one, oldest first. */
export function lastMonthKeys(now: Date, count: number, timeZone: string): string[] {
  const [y, m] = monthKey(now, timeZone).split('-').map(Number) as [number, number];
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const index = y * 12 + (m - 1) - i;
    keys.push(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`);
  }
  return keys;
}

/** Pure: `2026-06` -> `Jun 2026`. */
export function monthLabel(key: string): string {
  const [y, m] = key.split('-');
  return `${MONTHS[Number(m) - 1] ?? m} ${y}`;
}

/** Pure: a safe lower bound (UTC) for rows belonging to the oldest month key, minus a day of timezone slack. */
export function windowStart(oldestKey: string): Date {
  const [y, m] = oldestKey.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1) - 86_400_000);
}

export interface DatedAmount {
  at: Date;
  amount: Prisma.Decimal;
}

const sum = (values: Iterable<Prisma.Decimal>): Prisma.Decimal => {
  let total = new Prisma.Decimal(0);
  for (const v of values) total = total.add(v);
  return total;
};

/** Pure: month-by-month totals for the last `months` months (zero-filled, oldest first). */
export function bucketByMonth(rows: readonly DatedAmount[], now: Date, timeZone: string, months = 6): { month: string; amountInr: string }[] {
  const keys = lastMonthKeys(now, months, timeZone);
  const totals = new Map<string, Prisma.Decimal>(keys.map((k) => [k, new Prisma.Decimal(0)]));
  for (const row of rows) {
    const key = monthKey(row.at, timeZone);
    const current = totals.get(key);
    if (current) totals.set(key, current.add(row.amount));
  }
  return keys.map((k) => ({ month: monthLabel(k), amountInr: (totals.get(k) as Prisma.Decimal).toFixed(2) }));
}

/** Pure: total of rows whose instant falls in the current month of the timezone. */
export function totalForCurrentMonth(rows: readonly DatedAmount[], now: Date, timeZone: string): Prisma.Decimal {
  const key = monthKey(now, timeZone);
  return sum(rows.filter((r) => monthKey(r.at, timeZone) === key).map((r) => r.amount));
}

export interface StageInfo {
  id: string;
  name: string;
  position: number;
  pipelineOrder: number;
}

export interface StageTotals {
  stageId: string;
  count: number;
  value: Prisma.Decimal;
}

/**
 * Pure: pipeline funnel rows. Stages with the same name (several pipelines) are
 * merged; zero-filled so every open stage shows up; ordered by pipeline then position.
 */
export function mergePipelineStages(stages: readonly StageInfo[], totals: readonly StageTotals[]): { stage: string; valueInr: string; count: number }[] {
  const byStage = new Map(totals.map((t) => [t.stageId, t]));
  const merged = new Map<string, { order: [number, number]; value: Prisma.Decimal; count: number }>();
  for (const s of stages) {
    const t = byStage.get(s.id);
    const entry = merged.get(s.name) ?? { order: [s.pipelineOrder, s.position] as [number, number], value: new Prisma.Decimal(0), count: 0 };
    entry.value = entry.value.add(t?.value ?? 0);
    entry.count += t?.count ?? 0;
    if (s.pipelineOrder < entry.order[0] || (s.pipelineOrder === entry.order[0] && s.position < entry.order[1])) entry.order = [s.pipelineOrder, s.position];
    merged.set(s.name, entry);
  }
  return [...merged.entries()]
    .sort((a, b) => a[1].order[0] - b[1].order[0] || a[1].order[1] - b[1].order[1])
    .map(([stage, e]) => ({ stage, valueInr: e.value.toFixed(2), count: e.count }));
}

/** Pure: `part / whole` as a whole percentage (0 when whole is 0). */
export function percentage(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.round((part / whole) * 100);
}
