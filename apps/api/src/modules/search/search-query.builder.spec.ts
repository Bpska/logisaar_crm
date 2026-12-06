import type { Permission } from '@logisaar/shared-types';
import { buildSearchPlan, clampLimit, normalizeQuery, resultUrl, SEARCH_ENTITIES, textMatch, type SearchQuery } from './search-query.builder';

const STAFF_PERMS: Permission[] = ['leads:read', 'clients:read', 'contacts:read', 'projects:read', 'tasks:read', 'invoices:read', 'comms:read'];
const user = (over: Partial<{ id: string; roleName: string; permissions: Permission[]; isPortalUser: boolean; clientId: string | null }> = {}) => ({
  id: 'u1', roleName: 'admin', permissions: STAFF_PERMS, isPortalUser: false, clientId: null, ...over,
});
const whereOf = (queries: SearchQuery[], type: SearchQuery['type']) => queries.find((q) => q.type === type)?.where;
/** Every column name referenced anywhere in a where tree. */
const keysIn = (v: unknown, acc = new Set<string>()): Set<string> => {
  if (Array.isArray(v)) v.forEach((x) => keysIn(x, acc));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { acc.add(k); keysIn(x, acc); }
  return acc;
};

describe('search query builder', () => {
  it('normalizes and bounds the query and limit', () => {
    expect(normalizeQuery('  care   plus ')).toBe('care plus');
    expect(normalizeQuery('a')).toBeNull();
    expect(normalizeQuery(undefined)).toBeNull();
    expect(normalizeQuery('x'.repeat(500))).toHaveLength(100);
    expect(clampLimit(undefined)).toBe(5);
    expect(clampLimit(0)).toBe(5);
    expect(clampLimit(500)).toBe(20);
    expect(clampLimit(3.7)).toBe(3);
  });

  it('too-short queries plan nothing', () => {
    expect(buildSearchPlan(user(), 'a').queries).toEqual([]);
  });

  it('staff with every read permission search all 7 entities, using only allow-listed fields', () => {
    const plan = buildSearchPlan(user(), 'care');
    expect(plan.queries.map((q) => q.type)).toEqual(['client', 'lead', 'contact', 'project', 'task', 'invoice', 'message']);
    for (const q of plan.queries) {
      const allowed = new Set<string>([...SEARCH_ENTITIES[q.type].fields, 'OR', 'AND', 'contains', 'mode', 'conversation', 'deletedAt']);
      for (const k of keysIn(q.where)) expect(allowed).toContain(k);
    }
    expect(whereOf(plan.queries, 'client')).toEqual(textMatch(['name', 'email', 'phone'], 'care'));
    expect(textMatch(['name'], 'x')).toEqual({ OR: [{ name: { contains: 'x', mode: 'insensitive' } }] });
  });

  it('skips entities the user has no read permission for, and honours ?types=', () => {
    expect(buildSearchPlan(user({ permissions: ['projects:read', 'tasks:read'] }), 'care').queries.map((q) => q.type)).toEqual(['project', 'task']);
    expect(buildSearchPlan(user(), 'care', 5, ['invoice', 'lead']).queries.map((q) => q.type)).toEqual(['lead', 'invoice']);
  });

  it('applies record-level scope: sales see own leads, developers own projects/tasks', () => {
    const sales = buildSearchPlan(user({ roleName: 'sales' }), 'care').queries;
    expect(whereOf(sales, 'lead')).toEqual({ AND: [expect.objectContaining({ OR: expect.any(Array) }), { ownerId: 'u1' }] });
    const dev = buildSearchPlan(user({ roleName: 'developer' }), 'care').queries;
    expect(whereOf(dev, 'project')).toEqual({ AND: [expect.anything(), { OR: expect.arrayContaining([{ managerId: 'u1' }]) }] });
    expect(whereOf(dev, 'task')).toEqual({ AND: [expect.anything(), { OR: expect.arrayContaining([{ assigneeId: 'u1' }]) }] });
    const manager = buildSearchPlan(user({ roleName: 'sales', permissions: [...STAFF_PERMS, 'leads:manage'] }), 'care').queries;
    expect(keysIn(whereOf(manager, 'lead'))).not.toContain('ownerId');
  });

  it('portal users only ever query their own client, never staff-only entities', () => {
    const portal = user({ roleName: 'client', isPortalUser: true, clientId: 'client-A', permissions: [...STAFF_PERMS] });
    const { queries } = buildSearchPlan(portal, 'care');
    expect(queries.map((q) => q.type)).toEqual(['project', 'task', 'invoice']);
    expect(whereOf(queries, 'project')).toEqual({ AND: [expect.anything(), { clientId: 'client-A', isClientVisible: true }] });
    expect(whereOf(queries, 'task')).toEqual({ AND: [expect.anything(), { isClientVisible: true, project: { clientId: 'client-A', isClientVisible: true, deletedAt: null } }] });
    expect(whereOf(queries, 'invoice')).toEqual({ AND: [expect.anything(), { clientId: 'client-A', status: { notIn: ['draft', 'void'] } }] });
    // Every portal query pins clientId to the caller's client, so another client's rows can never match.
    for (const q of queries) expect(JSON.stringify(q.where)).toContain('"clientId":"client-A"');
    expect(JSON.stringify(queries)).not.toContain('client-B');
  });

  it('a portal user without a clientId gets no queries at all', () => {
    expect(buildSearchPlan(user({ isPortalUser: true, clientId: null }), 'care').queries).toEqual([]);
  });

  it('contacts also match "first last" across both name columns', () => {
    const where = whereOf(buildSearchPlan(user(), 'Sandeep Rath').queries, 'contact') as { OR: unknown[] };
    expect(where.OR).toContainEqual({ AND: [{ firstName: { contains: 'Sandeep', mode: 'insensitive' } }, { lastName: { contains: 'Rath', mode: 'insensitive' } }] });
  });

  it('builds deep links (portal users get portal routes)', () => {
    expect(resultUrl('lead', { id: 'L' }, false)).toBe('/leads/L');
    expect(resultUrl('contact', { id: 'C', clientId: 'K' }, false)).toBe('/clients/K');
    expect(resultUrl('contact', { id: 'C', leadId: 'L' }, false)).toBe('/leads/L');
    expect(resultUrl('task', { id: 'T', projectId: 'P' }, false)).toBe('/projects/P?task=T');
    expect(resultUrl('message', { id: 'M', conversationId: 'V' }, false)).toBe('/inbox?conversation=V');
    expect(resultUrl('invoice', { id: 'I' }, true)).toBe('/portal/invoices/I');
    expect(resultUrl('project', { id: 'P' }, true)).toBe('/portal');
  });
});
