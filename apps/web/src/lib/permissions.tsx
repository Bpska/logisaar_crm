import type { ReactNode } from 'react';
import type { AuthUser, Permission } from '@logisaar/shared-types';
import { useAuthStore } from '@/stores/auth';

/** Pure check: does the user hold the permission (or any/all of a list)? */
export function hasPermission(
  user: Pick<AuthUser, 'permissions'> | null | undefined,
  perm: Permission | Permission[] | undefined,
  mode: 'any' | 'all' = 'any',
): boolean {
  if (!perm || (Array.isArray(perm) && perm.length === 0)) return true;
  if (!user) return false;
  const have = new Set<string>(user.permissions ?? []);
  const list = Array.isArray(perm) ? perm : [perm];
  return mode === 'all' ? list.every((p) => have.has(p)) : list.some((p) => have.has(p));
}

/** Hook returning `can(perm)` bound to the current user. */
export function useCan() {
  const user = useAuthStore((s) => s.user);
  return (perm: Permission | Permission[], mode: 'any' | 'all' = 'any') => hasPermission(user, perm, mode);
}

interface CanProps {
  permission: Permission | Permission[];
  mode?: 'any' | 'all';
  fallback?: ReactNode;
  children: ReactNode;
}

/** Render children only when the current user has the permission. */
export function Can({ permission, mode = 'any', fallback = null, children }: CanProps) {
  const can = useCan();
  return <>{can(permission, mode) ? children : fallback}</>;
}
