import type { LeadAssignmentConditions, LeadSource, ServiceType } from '@logisaar/shared-types';

/**
 * Pure round-robin: the member after `lastId` in a stable (sorted) order, wrapping around.
 * Unknown/removed `lastId` restarts at the first member. Empty pool -> null.
 */
export function nextRoundRobin(memberIds: readonly string[], lastId: string | null | undefined): string | null {
  if (memberIds.length === 0) return null;
  const pool = [...new Set(memberIds)].sort();
  if (!lastId) return pool[0]!;
  const idx = pool.indexOf(lastId);
  if (idx === -1) {
    // Continue from where the removed member would have been.
    const after = pool.find((id) => id > lastId);
    return after ?? pool[0]!;
  }
  return pool[(idx + 1) % pool.length]!;
}

export interface AssignableLead {
  source: LeadSource;
  serviceInterest: ServiceType[];
  estimatedValue: string | number | null;
}

/** Pure: does the lead satisfy every condition present? (Empty conditions match everything.) */
export function matchesConditions(c: LeadAssignmentConditions | null | undefined, lead: AssignableLead): boolean {
  if (!c) return true;
  if (c.sources?.length && !c.sources.includes(lead.source)) return false;
  if (c.services?.length && !lead.serviceInterest.some((s) => c.services!.includes(s))) return false;
  const value = lead.estimatedValue === null ? null : Number(lead.estimatedValue);
  if (c.minBudget !== undefined && c.minBudget !== null && c.minBudget !== '') {
    if (value === null || value < Number(c.minBudget)) return false;
  }
  if (c.maxBudget !== undefined && c.maxBudget !== null && c.maxBudget !== '') {
    if (value === null || value > Number(c.maxBudget)) return false;
  }
  return true;
}
