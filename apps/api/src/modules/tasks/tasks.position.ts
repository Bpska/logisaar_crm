import { BadRequestException } from '@nestjs/common';

/** Spacing used for new / rebalanced kanban positions. */
export const POSITION_STEP = 1000;
/** Adjacent positions closer than this trigger a column rebalance. */
export const MIN_POSITION_GAP = 1e-6;
/** Positions beyond this magnitude are rejected (float precision guard). */
export const MAX_POSITION_ABS = 1e12;

export interface PositionedItem {
  id: string;
  position: number;
}

/** Pure: rejects NaN / Infinity / absurd magnitudes. */
export function assertValidPosition(position: number): number {
  if (!Number.isFinite(position) || Math.abs(position) > MAX_POSITION_ABS) {
    throw new BadRequestException({ message: 'position must be a finite number', details: { field: 'position' } });
  }
  return position;
}

/** Pure: position that sorts after everything in a column (STEP when the column is empty). */
export function positionAfter(maxPosition: number | null | undefined): number {
  return maxPosition === null || maxPosition === undefined ? POSITION_STEP : maxPosition + POSITION_STEP;
}

/** Pure: stable order by position, ties broken by id. */
export function sortByPosition<T extends PositionedItem>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

/** Pure: true when any two neighbours are closer than `minGap` (including duplicates). */
export function needsRebalance(sortedPositions: readonly number[], minGap: number = MIN_POSITION_GAP): boolean {
  for (let i = 1; i < sortedPositions.length; i++) {
    if ((sortedPositions[i] as number) - (sortedPositions[i - 1] as number) < minGap) return true;
  }
  return false;
}

/** Pure: evenly re-spaced positions (STEP, 2*STEP, ...) preserving the given order. */
export function respace<T extends PositionedItem>(ordered: readonly T[], step: number = POSITION_STEP): PositionedItem[] {
  return ordered.map((item, i) => ({ id: item.id, position: (i + 1) * step }));
}

export interface MovePlan {
  /** Final position of the moved task if no rebalance happens. */
  position: number;
  /** When set, ALL column positions (including the moved task) to persist. */
  rebalanced: PositionedItem[] | null;
}

/**
 * Pure: plans a kanban move. `column` is the destination column WITHOUT the moved
 * task. The task is inserted at `position`; if the resulting neighbour gaps are
 * tiny, the whole column is re-spaced (order preserved, the moved task winning
 * ties so it lands where the user dropped it).
 */
export function planMove(column: readonly PositionedItem[], movedId: string, position: number): MovePlan {
  assertValidPosition(position);
  const others = column.filter((c) => c.id !== movedId);
  const combined = [...others, { id: movedId, position }].sort(
    (a, b) => a.position - b.position || (a.id === movedId ? -1 : b.id === movedId ? 1 : a.id.localeCompare(b.id)),
  );
  if (!needsRebalance(combined.map((c) => c.position))) return { position, rebalanced: null };
  return { position, rebalanced: respace(combined) };
}
