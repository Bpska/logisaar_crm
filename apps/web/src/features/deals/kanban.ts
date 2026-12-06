import { toNumber } from '@/lib/format';
import type { KanbanDeal, KanbanStage } from './types';

/** Droppable id prefix of a stage column. */
export const STAGE_PREFIX = 'stage:';

/** Float position between two neighbours (1000-spaced when appending / prepending). */
export function positionBetween(before?: number, after?: number): number {
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return (after as number) - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

/** Weighted value = value x probability / 100 (prefers the server's `weightedValueInr`). */
export function weightedValue(deal: Pick<KanbanDeal, 'valueInr' | 'probability' | 'weightedValueInr'>): number {
  if (deal.weightedValueInr !== undefined && deal.weightedValueInr !== null) return toNumber(deal.weightedValueInr);
  const p = Math.min(100, Math.max(0, deal.probability ?? 0));
  return Math.round(toNumber(deal.valueInr) * p) / 100;
}

export function groupByStage(deals: KanbanDeal[], stages: KanbanStage[]): Record<string, KanbanDeal[]> {
  const out: Record<string, KanbanDeal[]> = Object.fromEntries(stages.map((s) => [s.id, [] as KanbanDeal[]]));
  for (const d of [...deals].sort((a, b) => a.position - b.position)) out[d.stageId]?.push(d);
  return out;
}

export interface ColumnTotals {
  count: number;
  value: number;
  weighted: number;
}

export function columnTotals(deals: KanbanDeal[]): ColumnTotals {
  return deals.reduce<ColumnTotals>((acc, d) => ({ count: acc.count + 1, value: acc.value + toNumber(d.valueInr), weighted: acc.weighted + weightedValue(d) }), { count: 0, value: 0, weighted: 0 });
}

/** Open-pipeline forecast: weighted value of open deals only. */
export function boardForecast(deals: KanbanDeal[]): ColumnTotals {
  return columnTotals(deals.filter((d) => (d.status ?? 'open') === 'open'));
}

/**
 * Target stage + float position for a dragged deal. `overId` is another deal id or a column
 * id (`stage:<id>`). Dragging downwards inside a column lands after the target card.
 * Returns null when nothing would change.
 */
export function computeDealMove(deals: KanbanDeal[], stages: KanbanStage[], activeId: string, overId: string): { stageId: string; position: number } | null {
  const active = deals.find((d) => d.id === activeId);
  if (!active || activeId === overId) return null;
  const columns = groupByStage(deals, stages);

  const over = overId.startsWith(STAGE_PREFIX) ? null : deals.find((d) => d.id === overId);
  const stageId = overId.startsWith(STAGE_PREFIX) ? overId.slice(STAGE_PREFIX.length) : over?.stageId;
  const column = stageId ? columns[stageId] : undefined;
  if (!stageId || !column || (!over && !overId.startsWith(STAGE_PREFIX))) return null;
  const target = column.filter((d) => d.id !== activeId);
  let index = target.length;
  if (over) {
    index = target.findIndex((d) => d.id === overId);
    if (stageId === active.stageId && column.findIndex((d) => d.id === activeId) < column.findIndex((d) => d.id === overId)) index += 1;
  }
  if (stageId === active.stageId && column.findIndex((d) => d.id === activeId) === index) return null;
  return { stageId, position: positionBetween(target[index - 1]?.position, target[index]?.position) };
}
