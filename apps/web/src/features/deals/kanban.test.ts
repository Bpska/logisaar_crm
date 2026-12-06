import { describe, expect, it } from 'vitest';
import { boardForecast, columnTotals, computeDealMove, positionBetween, STAGE_PREFIX, weightedValue } from './kanban';
import type { KanbanDeal, KanbanStage } from './types';

const stages: KanbanStage[] = [
  { id: 's1', name: 'New', position: 0, probability: 10 },
  { id: 's2', name: 'Proposal', position: 1, probability: 50 },
  { id: 'won', name: 'Won', position: 2, probability: 100, isWon: true },
];
const deal = (id: string, stageId: string, position: number, valueInr = '100000', probability = 10, status = 'open'): KanbanDeal => ({ id, title: id, pipelineId: 'p', stageId, position, valueInr, probability, status });
const deals = [deal('a', 's1', 1000), deal('b', 's1', 2000), deal('c', 's1', 3000), deal('d', 's2', 1000, '200000', 50)];

describe('positionBetween', () => {
  it('appends, prepends and bisects', () => {
    expect(positionBetween()).toBe(1000);
    expect(positionBetween(3000)).toBe(4000);
    expect(positionBetween(undefined, 1000)).toBe(0);
    expect(positionBetween(1000, 2000)).toBe(1500);
  });
});

describe('computeDealMove', () => {
  it('drops on an empty column -> first slot', () => {
    expect(computeDealMove(deals, stages, 'a', `${STAGE_PREFIX}won`)).toEqual({ stageId: 'won', position: 1000 });
  });
  it('drops on a column -> appended after its last card', () => {
    expect(computeDealMove(deals, stages, 'a', `${STAGE_PREFIX}s2`)).toEqual({ stageId: 's2', position: 2000 });
  });
  it('drops on a card in another column -> before that card', () => {
    expect(computeDealMove(deals, stages, 'b', 'd')).toEqual({ stageId: 's2', position: 0 });
  });
  it('reorders downwards within a column -> after the target (float midpoint)', () => {
    expect(computeDealMove(deals, stages, 'a', 'b')).toEqual({ stageId: 's1', position: 2500 });
  });
  it('reorders upwards within a column -> before the target', () => {
    expect(computeDealMove(deals, stages, 'c', 'a')).toEqual({ stageId: 's1', position: 0 });
    expect(computeDealMove(deals, stages, 'c', 'b')).toEqual({ stageId: 's1', position: 1500 });
  });
  it('returns null for no-ops and unknown targets', () => {
    expect(computeDealMove(deals, stages, 'a', 'a')).toBeNull();
    expect(computeDealMove(deals, stages, 'c', `${STAGE_PREFIX}s1`)).toBeNull();
    expect(computeDealMove(deals, stages, 'a', `${STAGE_PREFIX}nope`)).toBeNull();
    expect(computeDealMove(deals, stages, 'zzz', 'a')).toBeNull();
  });
});

describe('weighted totals', () => {
  it('uses the server value when present, else value x probability', () => {
    expect(weightedValue({ valueInr: '100000', probability: 25 })).toBe(25000);
    expect(weightedValue({ valueInr: '100000', probability: 25, weightedValueInr: '12345.67' })).toBe(12345.67);
  });
  it('sums count / value / weighted per column and forecasts open deals only', () => {
    expect(columnTotals(deals.slice(0, 3))).toEqual({ count: 3, value: 300000, weighted: 30000 });
    const all = [...deals, deal('w', 'won', 1000, '50000', 100, 'won')];
    expect(boardForecast(all)).toEqual({ count: 4, value: 500000, weighted: 130000 });
  });
});
