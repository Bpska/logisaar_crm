import type { Db } from '../prisma/prisma.types';

/**
 * Tenant-scoped existence checks for foreign keys that arrive in request bodies,
 * for modules that cannot import the owning module's repository (import cycles).
 * Always pass the transaction client of the surrounding unit of work.
 */
export function orgRefs(db: Db, orgId: string) {
  const live = { organizationId: orgId, deletedAt: null };
  return {
    lead: async (id: string) => (await db.lead.count({ where: { id, ...live } })) > 0,
    client: async (id: string) => (await db.client.count({ where: { id, ...live } })) > 0,
    company: async (id: string) => (await db.company.count({ where: { id, ...live } })) > 0,
    contact: async (id: string) => (await db.contact.count({ where: { id, ...live } })) > 0,
    deal: async (id: string) => (await db.deal.count({ where: { id, ...live } })) > 0,
    service: async (id: string) => (await db.service.count({ where: { id, ...live } })) > 0,
  };
}
