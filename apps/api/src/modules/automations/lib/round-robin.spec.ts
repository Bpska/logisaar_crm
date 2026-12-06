import { pickRoundRobin } from './round-robin';

describe('pickRoundRobin', () => {
  const pool = ['c', 'a', 'b'];

  it('starts with the first id (sorted) when nothing was assigned yet', () => {
    expect(pickRoundRobin(pool, null)).toBe('a');
    expect(pickRoundRobin(pool, undefined)).toBe('a');
  });

  it('rotates through the pool in order and wraps around', () => {
    let last: string | null = null;
    const picks: string[] = [];
    for (let i = 0; i < 7; i++) {
      last = pickRoundRobin(pool, last);
      picks.push(last as string);
    }
    expect(picks).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'a']);
  });

  it('is independent of the order candidates are supplied in, and ignores duplicates', () => {
    expect(pickRoundRobin(['b', 'a', 'a', 'c'], 'a')).toBe('b');
    expect(pickRoundRobin(['c', 'b', 'a'], 'a')).toBe('b');
  });

  it('continues from the right place when the last assignee left the pool', () => {
    expect(pickRoundRobin(['a', 'c', 'd'], 'b')).toBe('c');
    expect(pickRoundRobin(['a', 'c'], 'z')).toBe('a');
  });

  it('handles a single candidate and an empty pool', () => {
    expect(pickRoundRobin(['only'], 'only')).toBe('only');
    expect(pickRoundRobin([], 'a')).toBeNull();
  });

  it('distributes evenly over many assignments', () => {
    const counts: Record<string, number> = {};
    let last: string | null = null;
    for (let i = 0; i < 30; i++) {
      last = pickRoundRobin(['u1', 'u2', 'u3'], last);
      counts[last as string] = (counts[last as string] ?? 0) + 1;
    }
    expect(counts).toEqual({ u1: 10, u2: 10, u3: 10 });
  });
});
