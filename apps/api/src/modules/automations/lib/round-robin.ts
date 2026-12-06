/**
 * Picks the next candidate after `lastAssignedId` in a stable (sorted-by-id) rotation.
 * Works when the previous assignee has since left the pool: the next id in sort order is used.
 */
export function pickRoundRobin(candidateIds: readonly string[], lastAssignedId?: string | null): string | null {
  const sorted = [...new Set(candidateIds)].sort();
  if (sorted.length === 0) return null;
  if (!lastAssignedId) return sorted[0] ?? null;
  return sorted.find((id) => id > lastAssignedId) ?? sorted[0] ?? null;
}
