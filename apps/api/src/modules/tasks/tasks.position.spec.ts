import { BadRequestException } from '@nestjs/common';
import {
  MIN_POSITION_GAP,
  POSITION_STEP,
  assertValidPosition,
  needsRebalance,
  planMove,
  positionAfter,
  respace,
  sortByPosition,
} from './tasks.position';

const col = (...positions: number[]) => positions.map((position, i) => ({ id: `t${i + 1}`, position }));

describe('task kanban positions', () => {
  it('positionAfter appends after the column maximum (STEP for an empty column)', () => {
    expect(positionAfter(null)).toBe(POSITION_STEP);
    expect(positionAfter(undefined)).toBe(POSITION_STEP);
    expect(positionAfter(2500)).toBe(2500 + POSITION_STEP);
  });

  it('assertValidPosition rejects NaN, Infinity and absurd magnitudes', () => {
    expect(assertValidPosition(12.5)).toBe(12.5);
    expect(() => assertValidPosition(Number.NaN)).toThrow(BadRequestException);
    expect(() => assertValidPosition(Infinity)).toThrow(BadRequestException);
    expect(() => assertValidPosition(1e13)).toThrow(BadRequestException);
  });

  it('sortByPosition is stable on ties by id', () => {
    const sorted = sortByPosition([
      { id: 'b', position: 1 },
      { id: 'a', position: 1 },
      { id: 'c', position: 0 },
    ]);
    expect(sorted.map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });

  it('needsRebalance flags duplicate or tiny gaps only', () => {
    expect(needsRebalance([1000, 2000, 3000])).toBe(false);
    expect(needsRebalance([1000, 1000, 3000])).toBe(true);
    expect(needsRebalance([1000, 1000 + MIN_POSITION_GAP / 2])).toBe(true);
    expect(needsRebalance([])).toBe(false);
    expect(needsRebalance([5])).toBe(false);
  });

  it('respace renumbers in order with even gaps', () => {
    expect(respace(col(0.1, 0.2, 0.3))).toEqual([
      { id: 't1', position: 1000 },
      { id: 't2', position: 2000 },
      { id: 't3', position: 3000 },
    ]);
  });

  describe('planMove', () => {
    it('keeps the requested position when neighbours are far apart', () => {
      const plan = planMove(col(1000, 2000, 3000), 'moved', 1500);
      expect(plan).toEqual({ position: 1500, rebalanced: null });
    });

    it('handles dropping into an empty column', () => {
      expect(planMove([], 'moved', 1000)).toEqual({ position: 1000, rebalanced: null });
    });

    it('ignores the moved task already present in the column', () => {
      const column = [...col(1000, 3000), { id: 'moved', position: 9000 }];
      expect(planMove(column, 'moved', 2000)).toEqual({ position: 2000, rebalanced: null });
    });

    it('rebalances the whole column when the gap gets tiny, keeping the drop order', () => {
      const column = col(1000, 1000.0000001, 3000);
      const plan = planMove(column, 'moved', 1000.00000005);
      expect(plan.rebalanced).not.toBeNull();
      const ordered = [...(plan.rebalanced ?? [])].sort((a, b) => a.position - b.position).map((r) => r.id);
      expect(ordered).toHaveLength(4);
      expect(plan.rebalanced?.map((r) => r.position).sort((a, b) => a - b)).toEqual([1000, 2000, 3000, 4000]);
      // The moved task was dropped between t1 and t2: the order must survive the respacing.
      expect(ordered.indexOf('moved')).toBeGreaterThan(ordered.indexOf('t1'));
      expect(ordered.indexOf('moved')).toBeLessThan(ordered.indexOf('t2'));
    });

    it('a repeated halving (float exhaustion) eventually triggers a rebalance', () => {
      let lo = 1000;
      const hi = 2000;
      let rebalanced = false;
      for (let i = 0; i < 80 && !rebalanced; i++) {
        const middle = (lo + hi) / 2;
        const plan = planMove([{ id: 'a', position: lo }, { id: 'b', position: hi }], `m${i}`, middle);
        rebalanced = plan.rebalanced !== null;
        lo = middle;
      }
      expect(rebalanced).toBe(true);
    });

    it('puts the moved task first among equal positions', () => {
      const plan = planMove(col(1000, 2000), 'moved', 1000);
      const ordered = [...(plan.rebalanced ?? [])].sort((a, b) => a.position - b.position).map((r) => r.id);
      expect(ordered).toEqual(['moved', 't1', 't2']);
    });
  });
});
