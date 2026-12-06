import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const MS_PER_MINUTE = 60_000;

export interface DurationInput {
  startedAt: Date;
  /** `null` / `undefined` = no explicit end. */
  endedAt?: Date | null;
  minutes?: number;
}

export interface ResolvedDuration {
  endedAt: Date | null;
  minutes: number;
}

/**
 * Pure: derives the stored `{ endedAt, minutes }`.
 *  - explicit end: minutes = rounded difference
 *  - otherwise explicit minutes: end = start + minutes (manual entry)
 *  - otherwise: a running timer (`endedAt` null, 0 minutes)
 */
export function resolveDuration(input: DurationInput): ResolvedDuration {
  if (input.endedAt) {
    const diff = input.endedAt.getTime() - input.startedAt.getTime();
    if (diff < 0) throw new BadRequestException({ message: 'endedAt must not be before startedAt', details: { field: 'endedAt' } });
    return { endedAt: input.endedAt, minutes: Math.round(diff / MS_PER_MINUTE) };
  }
  if (input.minutes !== undefined) {
    return { endedAt: new Date(input.startedAt.getTime() + input.minutes * MS_PER_MINUTE), minutes: input.minutes };
  }
  return { endedAt: null, minutes: 0 };
}

/** Pure: billed amount for one entry (null when not billable or no rate). */
export function entryAmount(minutes: number, billable: boolean, hourlyRate: Prisma.Decimal | null): Prisma.Decimal | null {
  if (!billable || hourlyRate === null) return null;
  return new Prisma.Decimal(minutes).div(60).mul(hourlyRate);
}

export interface RateGroup {
  billable: boolean;
  hourlyRate: Prisma.Decimal | null;
  minutes: number;
}

/** Pure: totals from `groupBy(billable, hourlyRate)` rows. */
export function summariseRateGroups(groups: readonly RateGroup[]): {
  totalMinutes: number;
  billableMinutes: number;
  billableAmount: Prisma.Decimal;
} {
  let totalMinutes = 0;
  let billableMinutes = 0;
  let billableAmount = new Prisma.Decimal(0);
  for (const g of groups) {
    totalMinutes += g.minutes;
    if (!g.billable) continue;
    billableMinutes += g.minutes;
    const amount = entryAmount(g.minutes, true, g.hourlyRate);
    if (amount) billableAmount = billableAmount.add(amount);
  }
  return { totalMinutes, billableMinutes, billableAmount };
}
