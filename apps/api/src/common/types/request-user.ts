import type { Permission, SystemRole } from '@logisaar/shared-types';

/**
 * The authenticated principal attached to `req.user` by JwtStrategy.
 * Get it in controllers with `@CurrentUser()` and pass it down to services.
 */
export interface RequestUser {
  id: string;
  organizationId: string;
  organizationSlug: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  roleId: string;
  roleName: SystemRole | string;
  isPortalUser: boolean;
  /** Portal users only: the client every query must be scoped to. */
  clientId: string | null;
  permissions: Permission[];
  /** user_sessions.id of the access token (absent for legacy tokens and internal callers). */
  sessionId?: string;
}
