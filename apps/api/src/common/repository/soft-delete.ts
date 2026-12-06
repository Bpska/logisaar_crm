/** Soft-delete helpers. Rows are never hard-deleted by business code. */

/** Filter fragment for "not soft-deleted". */
export const notDeleted = { deletedAt: null } as const;

/** Update payload that soft-deletes a row. */
export function softDeleteData(at: Date = new Date()): { deletedAt: Date } {
  return { deletedAt: at };
}

/**
 * Tenant + soft-delete scope. Wraps the caller's filter in AND so that a caller
 * can never override organizationId / deletedAt (e.g. by passing their own).
 */
export function tenantScope<W extends object>(organizationId: string, where?: W): W {
  return { AND: [where ?? {}, { organizationId, deletedAt: null }] } as unknown as W;
}
