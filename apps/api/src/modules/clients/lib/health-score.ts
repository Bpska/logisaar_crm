/**
 * Pure client health-score formula (0-100, higher is healthier).
 *
 * Inputs are cheap aggregates the repository can compute in one round trip
 * (see `ClientsRepository.healthFactors`). Kept pure + exported so the
 * formula itself is unit-testable without touching the database.
 *
 * Starts at 100 and subtracts weighted penalties, each capped so one bad
 * factor cannot by itself zero out an otherwise healthy client:
 *   - Days since last contact (message or logged activity): 2 pts/day over a
 *     7-day grace period, capped at 30.
 *   - Overdue tasks: 5 pts each, capped at 25.
 *   - Unpaid/overdue invoices: 8 pts each, capped at 30.
 *   - Average reply time to inbound messages: >48h costs 10, >24h costs 5.
 */
export interface HealthScoreFactors {
  /** Days since the most recent message or activity-log entry; null when there has never been one. */
  daysSinceLastActivity: number | null;
  overdueTaskCount: number;
  overdueInvoiceCount: number;
  /** Average hours between an inbound message and the next outbound reply; null when there is no sample. */
  avgResponseHours: number | null;
}

const GRACE_DAYS = 7;
const MAX_INACTIVITY_PENALTY = 30;
const PER_OVERDUE_TASK_PENALTY = 5;
const MAX_TASK_PENALTY = 25;
const PER_OVERDUE_INVOICE_PENALTY = 8;
const MAX_INVOICE_PENALTY = 30;

export function computeHealthScore(f: HealthScoreFactors): number {
  let score = 100;

  if (f.daysSinceLastActivity === null) {
    score -= MAX_INACTIVITY_PENALTY; // never contacted — treat as fully stale
  } else if (f.daysSinceLastActivity > GRACE_DAYS) {
    score -= Math.min(MAX_INACTIVITY_PENALTY, (f.daysSinceLastActivity - GRACE_DAYS) * 2);
  }

  score -= Math.min(MAX_TASK_PENALTY, f.overdueTaskCount * PER_OVERDUE_TASK_PENALTY);
  score -= Math.min(MAX_INVOICE_PENALTY, f.overdueInvoiceCount * PER_OVERDUE_INVOICE_PENALTY);

  if (f.avgResponseHours !== null) {
    if (f.avgResponseHours > 48) score -= 10;
    else if (f.avgResponseHours > 24) score -= 5;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}
