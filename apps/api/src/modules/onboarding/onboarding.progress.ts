import type { OnboardingItemStatus, OnboardingStage } from '@logisaar/shared-types';

/** Item statuses that count towards progress. */
export const DONE_ITEM_STATUSES: readonly OnboardingItemStatus[] = ['completed', 'skipped'];

export interface ProgressResult {
  total: number;
  done: number;
  percent: number;
  /** True once any item has left `pending`. */
  started: boolean;
}

/** Pure: checklist progress from item statuses (done = completed or skipped). */
export function computeChecklistProgress(statuses: readonly OnboardingItemStatus[]): ProgressResult {
  const total = statuses.length;
  const done = statuses.filter((s) => DONE_ITEM_STATUSES.includes(s)).length;
  return {
    total,
    done,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    started: statuses.some((s) => s !== 'pending'),
  };
}

/**
 * Pure: onboarding stage from progress.
 * 100% -> completed; nothing touched -> not_started; then kickoff (<25),
 * collecting_assets (<60), access_setup (<90) and in_review.
 */
export function stageForProgress(progress: Pick<ProgressResult, 'total' | 'percent' | 'started'>): OnboardingStage {
  if (progress.total > 0 && progress.percent >= 100) return 'completed';
  if (!progress.started) return 'not_started';
  if (progress.percent < 25) return 'kickoff';
  if (progress.percent < 60) return 'collecting_assets';
  if (progress.percent < 90) return 'access_setup';
  return 'in_review';
}
