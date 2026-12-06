export interface DependencyEdge {
  taskId: string;
  dependsOnId: string;
}

/**
 * Pure: would adding `taskId -> dependsOnId` create a cycle, given the existing edges?
 * A cycle exists iff `taskId` is already reachable FROM `dependsOnId` by following
 * existing "depends on" edges (i.e. dependsOnId, transitively, depends on taskId).
 * A self-dependency (taskId === dependsOnId) always counts as a cycle.
 */
export function wouldCreateCycle(edges: readonly DependencyEdge[], taskId: string, dependsOnId: string): boolean {
  if (taskId === dependsOnId) return true;
  const byTask = new Map<string, string[]>();
  for (const e of edges) {
    const list = byTask.get(e.taskId);
    if (list) list.push(e.dependsOnId);
    else byTask.set(e.taskId, [e.dependsOnId]);
  }
  const seen = new Set<string>();
  const stack = [dependsOnId];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    if (current === taskId) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    for (const next of byTask.get(current) ?? []) stack.push(next);
  }
  return false;
}
