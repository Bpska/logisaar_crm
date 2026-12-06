import { wouldCreateCycle } from './task-dependencies';

describe('wouldCreateCycle', () => {
  it('rejects a task depending on itself', () => {
    expect(wouldCreateCycle([], 'a', 'a')).toBe(true);
  });

  it('allows a fresh, acyclic edge', () => {
    expect(wouldCreateCycle([], 'a', 'b')).toBe(false);
  });

  it('allows a diamond (b and c both depend on d, a depends on both)', () => {
    const edges = [
      { taskId: 'a', dependsOnId: 'b' },
      { taskId: 'b', dependsOnId: 'd' },
      { taskId: 'c', dependsOnId: 'd' },
    ];
    expect(wouldCreateCycle(edges, 'a', 'c')).toBe(false);
  });

  it('rejects a direct 2-cycle (b already depends on a, now a -> b)', () => {
    const edges = [{ taskId: 'b', dependsOnId: 'a' }];
    expect(wouldCreateCycle(edges, 'a', 'b')).toBe(true);
  });

  it('rejects a longer transitive cycle (c -> b -> a, now a -> c)', () => {
    const edges = [
      { taskId: 'c', dependsOnId: 'b' },
      { taskId: 'b', dependsOnId: 'a' },
    ];
    expect(wouldCreateCycle(edges, 'a', 'c')).toBe(true);
  });

  it('is unaffected by unrelated edges', () => {
    const edges = [
      { taskId: 'x', dependsOnId: 'y' },
      { taskId: 'y', dependsOnId: 'z' },
    ];
    expect(wouldCreateCycle(edges, 'a', 'b')).toBe(false);
  });
});
