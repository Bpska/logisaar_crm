import { Injectable } from '@nestjs/common';
import type { Permission } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import type { RequestUser } from '../types/request-user';

/** Resources that support record-level ("own records only") scoping. */
export type ScopedResource = 'leads' | 'projects' | 'tasks';

/**
 * Role name -> resources its users only see their own records of. A user is restricted unless
 * they also hold `<resource>:manage` (grant it in the permission matrix to lift the restriction).
 * Portal users are isolated separately (portal routes scope by clientId; staff routes reject them).
 */
export const ROLE_RECORD_SCOPES: Readonly<Record<string, readonly ScopedResource[]>> = {
  sales: ['leads'],
  developer: ['projects', 'tasks'],
};

/** Pure: is this user limited to their own records of `resource`? */
export function isOwnOnly(user: Pick<RequestUser, 'roleName' | 'permissions'>, resource: ScopedResource): boolean {
  const scoped = ROLE_RECORD_SCOPES[user.roleName]?.includes(resource) ?? false;
  return scoped && !user.permissions.includes(`${resource}:manage` as Permission);
}

/** Pure: extra where for leads (owner = self), or undefined when unrestricted. */
export function leadScope(user: Pick<RequestUser, 'id' | 'roleName' | 'permissions'>): Prisma.LeadWhereInput | undefined {
  return isOwnOnly(user, 'leads') ? { ownerId: user.id } : undefined;
}

/** Pure: projects the user manages, is a member of, or has an assigned task in. */
export function projectScope(user: Pick<RequestUser, 'id' | 'roleName' | 'permissions'>): Prisma.ProjectWhereInput | undefined {
  if (!isOwnOnly(user, 'projects')) return undefined;
  return {
    OR: [
      { managerId: user.id },
      { members: { some: { userId: user.id, deletedAt: null } } },
      { tasks: { some: { assigneeId: user.id, deletedAt: null } } },
    ],
  };
}

/** Pure: tasks assigned to / created by the user, or in a project they belong to. */
export function taskScope(user: Pick<RequestUser, 'id' | 'roleName' | 'permissions'>): Prisma.TaskWhereInput | undefined {
  if (!isOwnOnly(user, 'tasks')) return undefined;
  return {
    OR: [
      { assigneeId: user.id },
      { createdById: user.id },
      { project: { OR: [{ managerId: user.id }, { members: { some: { userId: user.id, deletedAt: null } } }] } },
    ],
  };
}

/** Pure: AND a scope onto a filter, leaving the filter untouched when there is no scope. */
export function withScope<W extends object>(where: W, scope: W | undefined): W {
  if (!scope) return where;
  return (Object.keys(where).length ? { AND: [where, scope] } : scope) as W;
}

/** Injectable facade over the pure helpers (for services that prefer DI). */
@Injectable()
export class ScopeService {
  isOwnOnly = isOwnOnly;
  leads = leadScope;
  projects = projectScope;
  tasks = taskScope;
}
