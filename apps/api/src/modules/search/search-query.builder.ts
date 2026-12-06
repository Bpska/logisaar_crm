/**
 * Pure query builder for `GET /search` (unit-tested in search-query.builder.spec.ts).
 *
 * Only the entities and text fields allow-listed in SEARCH_ENTITIES are ever searched. Each
 * entity also needs the user's `<resource>:read` permission and gets the same record-level scope
 * as its list endpoint (leadScope / projectScope / taskScope). Portal users only ever get rows of
 * their own client (client-visible projects/tasks, issued invoices), never staff-only entities.
 * Tenant (`organizationId`) and soft-delete scoping is added by SearchRepository on every query.
 * Matching is case-insensitive substring (`ILIKE '%q%'`), served by the pg_trgm GIN indexes.
 */
import type { Permission, SearchEntityType } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { leadScope, projectScope, taskScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';

export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 100;
export const SEARCH_DEFAULT_LIMIT = 5;
export const SEARCH_MAX_LIMIT = 20;

/** Allow-list: entity -> (permission, searchable text columns, label, portal-visible?). */
export const SEARCH_ENTITIES = {
  lead: { permission: 'leads:read', label: 'Leads', portal: false, fields: ['name', 'email', 'companyName', 'phone'] as const satisfies readonly (keyof Prisma.LeadWhereInput)[] },
  client: { permission: 'clients:read', label: 'Clients', portal: false, fields: ['name', 'email', 'phone'] as const satisfies readonly (keyof Prisma.ClientWhereInput)[] },
  contact: { permission: 'contacts:read', label: 'Contacts', portal: false, fields: ['firstName', 'lastName', 'email', 'phone'] as const satisfies readonly (keyof Prisma.ContactWhereInput)[] },
  project: { permission: 'projects:read', label: 'Projects', portal: true, fields: ['name', 'code'] as const satisfies readonly (keyof Prisma.ProjectWhereInput)[] },
  task: { permission: 'tasks:read', label: 'Tasks', portal: true, fields: ['title'] as const satisfies readonly (keyof Prisma.TaskWhereInput)[] },
  invoice: { permission: 'invoices:read', label: 'Invoices', portal: true, fields: ['invoiceNumber', 'billingName'] as const satisfies readonly (keyof Prisma.InvoiceWhereInput)[] },
  message: { permission: 'comms:read', label: 'Messages', portal: false, fields: ['subject', 'body'] as const satisfies readonly (keyof Prisma.MessageWhereInput)[] },
} as const satisfies Record<SearchEntityType, { permission: Permission; label: string; portal: boolean; fields: readonly string[] }>;

/** Display order of groups in the response. */
export const SEARCH_ORDER: readonly SearchEntityType[] = ['client', 'lead', 'contact', 'project', 'task', 'invoice', 'message'];

/** Invoices a client must never see (same rule as the portal invoice list). */
export const PORTAL_HIDDEN_INVOICE_STATUSES = ['draft', 'void'] as const;

export type SearchQuery =
  | { type: 'lead'; where: Prisma.LeadWhereInput }
  | { type: 'client'; where: Prisma.ClientWhereInput }
  | { type: 'contact'; where: Prisma.ContactWhereInput }
  | { type: 'project'; where: Prisma.ProjectWhereInput }
  | { type: 'task'; where: Prisma.TaskWhereInput }
  | { type: 'invoice'; where: Prisma.InvoiceWhereInput }
  | { type: 'message'; where: Prisma.MessageWhereInput };

export interface SearchPlan {
  q: string;
  limit: number;
  queries: SearchQuery[];
}

type SearchUser = Pick<RequestUser, 'id' | 'roleName' | 'permissions' | 'isPortalUser' | 'clientId'>;

/** Pure: trims/collapses whitespace and caps the length; null when too short to search. */
export function normalizeQuery(raw: string | undefined | null): string | null {
  const q = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX_LENGTH);
  return q.length >= SEARCH_MIN_LENGTH ? q : null;
}

export function clampLimit(limit: number | undefined): number {
  if (!limit || !Number.isFinite(limit)) return SEARCH_DEFAULT_LIMIT;
  return Math.max(1, Math.min(SEARCH_MAX_LIMIT, Math.floor(limit)));
}

/** `{ OR: [{ f1: { contains: q, mode: 'insensitive' } }, ...] }` over allow-listed fields only. */
export function textMatch<W>(fields: readonly string[], q: string): W {
  return { OR: fields.map((f) => ({ [f]: { contains: q, mode: 'insensitive' } })) } as W;
}

const and = <W>(...parts: (W | undefined)[]): W => {
  const list = parts.filter((p): p is W => !!p);
  return (list.length === 1 ? list[0] : { AND: list }) as W;
};

/** Pure: which entities this user may search, each with its scoped where (tenant scope added later). */
export function buildSearchPlan(user: SearchUser, rawQ: string, rawLimit?: number, types?: readonly SearchEntityType[]): SearchPlan {
  const q = normalizeQuery(rawQ);
  const limit = clampLimit(rawLimit);
  if (!q) return { q: (rawQ ?? '').trim(), limit, queries: [] };
  const wanted = new Set(types?.length ? types : SEARCH_ORDER);
  const can = (t: SearchEntityType) => wanted.has(t) && user.permissions.includes(SEARCH_ENTITIES[t].permission);
  const queries: SearchQuery[] = [];

  if (user.isPortalUser) {
    // Portal: own client only; no clientId means no results at all.
    const clientId = user.clientId;
    if (!clientId) return { q, limit, queries };
    if (can('project') && SEARCH_ENTITIES.project.portal)
      queries.push({ type: 'project', where: and<Prisma.ProjectWhereInput>(textMatch(SEARCH_ENTITIES.project.fields, q), { clientId, isClientVisible: true }) });
    if (can('task') && SEARCH_ENTITIES.task.portal)
      queries.push({
        type: 'task',
        where: and<Prisma.TaskWhereInput>(textMatch(SEARCH_ENTITIES.task.fields, q), { isClientVisible: true, project: { clientId, isClientVisible: true, deletedAt: null } }),
      });
    if (can('invoice') && SEARCH_ENTITIES.invoice.portal)
      queries.push({
        type: 'invoice',
        where: and<Prisma.InvoiceWhereInput>(textMatch(SEARCH_ENTITIES.invoice.fields, q), { clientId, status: { notIn: [...PORTAL_HIDDEN_INVOICE_STATUSES] } }),
      });
    return { q, limit, queries };
  }

  if (can('client')) queries.push({ type: 'client', where: textMatch(SEARCH_ENTITIES.client.fields, q) });
  if (can('lead')) queries.push({ type: 'lead', where: and<Prisma.LeadWhereInput>(textMatch(SEARCH_ENTITIES.lead.fields, q), leadScope(user)) });
  if (can('contact')) queries.push({ type: 'contact', where: contactMatch(q) });
  if (can('project')) queries.push({ type: 'project', where: and<Prisma.ProjectWhereInput>(textMatch(SEARCH_ENTITIES.project.fields, q), projectScope(user)) });
  if (can('task')) queries.push({ type: 'task', where: and<Prisma.TaskWhereInput>(textMatch(SEARCH_ENTITIES.task.fields, q), taskScope(user)) });
  if (can('invoice')) queries.push({ type: 'invoice', where: textMatch(SEARCH_ENTITIES.invoice.fields, q) });
  if (can('message')) queries.push({ type: 'message', where: and<Prisma.MessageWhereInput>(textMatch(SEARCH_ENTITIES.message.fields, q), { conversation: { deletedAt: null } }) });
  return { q, limit, queries };
}

/** Contacts: any field, or "first last" split across both name columns. */
function contactMatch(q: string): Prisma.ContactWhereInput {
  const base = textMatch<Prisma.ContactWhereInput>(SEARCH_ENTITIES.contact.fields, q);
  const [first, ...rest] = q.split(' ');
  if (!rest.length) return base;
  return {
    OR: [
      ...(base.OR as Prisma.ContactWhereInput[]),
      { AND: [{ firstName: { contains: first, mode: 'insensitive' } }, { lastName: { contains: rest.join(' '), mode: 'insensitive' } }] },
    ],
  };
}

/** Pure: frontend route for a hit (portal users get portal routes). */
export function resultUrl(
  type: SearchEntityType,
  row: { id: string; clientId?: string | null; leadId?: string | null; projectId?: string | null; conversationId?: string | null },
  portal: boolean,
): string {
  if (portal) return type === 'invoice' ? `/portal/invoices/${row.id}` : '/portal';
  switch (type) {
    case 'lead':
      return `/leads/${row.id}`;
    case 'client':
      return `/clients/${row.id}`;
    case 'contact':
      return row.clientId ? `/clients/${row.clientId}` : row.leadId ? `/leads/${row.leadId}` : '/clients';
    case 'project':
      return `/projects/${row.id}`;
    case 'task':
      return row.projectId ? `/projects/${row.projectId}?task=${row.id}` : `/tasks?task=${row.id}`;
    case 'invoice':
      return `/invoices/${row.id}`;
    case 'message':
      return `/inbox?conversation=${row.conversationId ?? ''}`;
  }
}
