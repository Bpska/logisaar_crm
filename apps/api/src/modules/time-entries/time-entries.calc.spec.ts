import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { entryAmount, resolveDuration, summariseRateGroups } from './time-entries.calc';

const start = new Date('2026-11-02T09:00:00Z');

describe('resolveDuration', () => {
  it('derives minutes from an explicit end', () => {
    const end = new Date('2026-11-02T10:30:20Z');
    expect(resolveDuration({ startedAt: start, endedAt: end })).toEqual({ endedAt: end, minutes: 90 });
  });

  it('derives the end from manual minutes', () => {
    expect(resolveDuration({ startedAt: start, minutes: 45 })).toEqual({ endedAt: new Date('2026-11-02T09:45:00Z'), minutes: 45 });
  });

  it('treats no end and no minutes as a running timer', () => {
    expect(resolveDuration({ startedAt: start })).toEqual({ endedAt: null, minutes: 0 });
    expect(resolveDuration({ startedAt: start, endedAt: null })).toEqual({ endedAt: null, minutes: 0 });
  });

  it('an explicit end wins over minutes, and a negative span is rejected', () => {
    const end = new Date('2026-11-02T09:10:00Z');
    expect(resolveDuration({ startedAt: start, endedAt: end, minutes: 999 }).minutes).toBe(10);
    expect(() => resolveDuration({ startedAt: start, endedAt: new Date('2026-11-02T08:00:00Z') })).toThrow(BadRequestException);
  });
});

describe('time totals', () => {
  it('entryAmount is minutes/60 x rate for billable entries with a rate only', () => {
    expect(entryAmount(90, true, new Prisma.Decimal('1000'))?.toFixed(2)).toBe('1500.00');
    expect(entryAmount(90, false, new Prisma.Decimal('1000'))).toBeNull();
    expect(entryAmount(90, true, null)).toBeNull();
  });

  it('summariseRateGroups separates billable minutes and sums amounts across rates', () => {
    const out = summariseRateGroups([
      { billable: true, hourlyRate: new Prisma.Decimal('1000'), minutes: 120 },
      { billable: true, hourlyRate: new Prisma.Decimal('500'), minutes: 60 },
      { billable: true, hourlyRate: null, minutes: 30 },
      { billable: false, hourlyRate: new Prisma.Decimal('1000'), minutes: 200 },
    ]);
    expect(out.totalMinutes).toBe(410);
    expect(out.billableMinutes).toBe(210);
    expect(out.billableAmount.toFixed(2)).toBe('2500.00');
  });
});
