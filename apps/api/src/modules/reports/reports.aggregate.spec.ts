import { Prisma } from '@prisma/client';
import {
  bucketByMonth,
  lastMonthKeys,
  mergePipelineStages,
  monthKey,
  monthLabel,
  percentage,
  safeTimezone,
  totalForCurrentMonth,
  windowStart,
} from './reports.aggregate';

const IST = 'Asia/Kolkata';
const d = (v: string | number) => new Prisma.Decimal(v);

describe('month helpers', () => {
  it('monthKey respects the timezone around month boundaries', () => {
    const instant = new Date('2026-10-31T19:00:00Z'); // 00:30 on 1 Nov in IST
    expect(monthKey(instant, 'UTC')).toBe('2026-10');
    expect(monthKey(instant, IST)).toBe('2026-11');
  });

  it('lastMonthKeys walks back across a year boundary, oldest first', () => {
    expect(lastMonthKeys(new Date('2026-02-10T00:00:00Z'), 6, 'UTC')).toEqual([
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
  });

  it('labels months and falls back to the default timezone for junk', () => {
    expect(monthLabel('2026-06')).toBe('Jun 2026');
    expect(safeTimezone('Not/AZone')).toBe(IST);
    expect(safeTimezone(null)).toBe(IST);
    expect(safeTimezone('UTC')).toBe('UTC');
  });

  it('windowStart leaves a day of slack before the oldest month', () => {
    expect(windowStart('2026-06').toISOString()).toBe('2026-05-31T00:00:00.000Z');
  });
});

describe('bucketByMonth', () => {
  const now = new Date('2026-11-15T09:00:00Z');

  it('zero-fills six months, sums per month in the org timezone and drops out-of-window rows', () => {
    const rows = [
      { at: new Date('2026-11-02T10:00:00Z'), amount: d('1000.50') },
      { at: new Date('2026-11-10T10:00:00Z'), amount: d('499.50') },
      { at: new Date('2026-10-31T19:00:00Z'), amount: d('300') }, // already November in IST
      { at: new Date('2026-08-05T10:00:00Z'), amount: d('2000') },
      { at: new Date('2026-04-30T10:00:00Z'), amount: d('9999') }, // before the window
    ];
    const out = bucketByMonth(rows, now, IST, 6);
    expect(out.map((o) => o.month)).toEqual(['Jun 2026', 'Jul 2026', 'Aug 2026', 'Sep 2026', 'Oct 2026', 'Nov 2026']);
    expect(out.map((o) => o.amountInr)).toEqual(['0.00', '0.00', '2000.00', '0.00', '0.00', '1800.00']);
  });

  it('returns six zero rows when there is no data', () => {
    const out = bucketByMonth([], now, IST, 6);
    expect(out).toHaveLength(6);
    expect(out.every((o) => o.amountInr === '0.00')).toBe(true);
  });
});

describe('totalForCurrentMonth', () => {
  it('sums only the current month in the org timezone', () => {
    const now = new Date('2026-11-15T09:00:00Z');
    const rows = [
      { at: new Date('2026-11-03T00:00:00Z'), amount: d('100') },
      { at: new Date('2026-10-20T00:00:00Z'), amount: d('50') },
      { at: new Date('2026-10-31T20:00:00Z'), amount: d('25') }, // 1 Nov in IST
    ];
    expect(totalForCurrentMonth(rows, now, IST).toFixed(2)).toBe('125.00');
    expect(totalForCurrentMonth(rows, now, 'UTC').toFixed(2)).toBe('100.00');
  });
});

describe('mergePipelineStages', () => {
  it('zero-fills stages, merges same-named stages across pipelines and orders by pipeline then position', () => {
    const stages = [
      { id: 's2', name: 'Qualified', position: 1, pipelineOrder: 0 },
      { id: 's1', name: 'New', position: 0, pipelineOrder: 0 },
      { id: 's3', name: 'Proposal', position: 2, pipelineOrder: 0 },
      { id: 'o1', name: 'Qualified', position: 0, pipelineOrder: 1 },
    ];
    const totals = [
      { stageId: 's2', count: 2, value: d('250000') },
      { stageId: 'o1', count: 1, value: d('50000.25') },
    ];
    expect(mergePipelineStages(stages, totals)).toEqual([
      { stage: 'New', valueInr: '0.00', count: 0 },
      { stage: 'Qualified', valueInr: '300000.25', count: 3 },
      { stage: 'Proposal', valueInr: '0.00', count: 0 },
    ]);
  });
});

describe('percentage', () => {
  it('rounds and guards division by zero', () => {
    expect(percentage(1, 3)).toBe(33);
    expect(percentage(2, 3)).toBe(67);
    expect(percentage(5, 0)).toBe(0);
  });
});
