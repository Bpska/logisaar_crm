export interface RetainerUsage {
  hoursIncluded: number;
  hoursUsed: number;
  hoursRemaining: number;
  /** 0-100, uncapped above 100 when the client has gone over their included hours. */
  percentUsed: number;
}

/** Pure: retainer usage from included hours and minutes logged against the period. */
export function computeRetainerUsage(hoursIncluded: number, minutesUsed: number): RetainerUsage {
  const hoursUsed = Math.round((minutesUsed / 60) * 100) / 100;
  const hoursRemaining = Math.round((hoursIncluded - hoursUsed) * 100) / 100;
  const percentUsed = hoursIncluded > 0 ? Math.round((hoursUsed / hoursIncluded) * 10000) / 100 : hoursUsed > 0 ? 100 : 0;
  return { hoursIncluded, hoursUsed, hoursRemaining, percentUsed };
}

/** Pure: the retainer period (from a list) that contains `now`, else the most recently started one, else `null`. */
export function currentRetainerPeriod<T extends { periodStart: Date; periodEnd: Date }>(periods: readonly T[], now: Date = new Date()): T | null {
  const containing = periods.find((p) => p.periodStart <= now && now < p.periodEnd);
  if (containing) return containing;
  if (periods.length === 0) return null;
  return [...periods].sort((a, b) => b.periodStart.getTime() - a.periodStart.getTime())[0] ?? null;
}
