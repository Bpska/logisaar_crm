import type { AuthUser, SystemRole } from '@logisaar/shared-types';
import { splitName } from '../../common/mapping/serialize';
import type { RequestUser } from '../../common/types/request-user';

export function toAuthUser(user: RequestUser): AuthUser {
  return {
    id: user.id,
    email: user.email,
    ...splitName(user.name),
    name: user.name,
    organizationId: user.organizationId,
    organizationSlug: user.organizationSlug,
    role: user.roleName as SystemRole,
    roleId: user.roleId,
    isPortalUser: user.isPortalUser,
    clientId: user.clientId,
    avatarUrl: user.avatarUrl,
    permissions: user.permissions,
  };
}
