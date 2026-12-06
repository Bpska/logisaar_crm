import { isoOrNull, splitName } from '../../common/mapping/serialize';
import type { UserResponseDto } from './dto/user.dto';
import type { UserRow } from './users.repository';

/** Never exposes passwordHash / refreshTokenHash. */
export function toUserDto(row: UserRow): UserResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    email: row.email,
    name: row.name,
    ...splitName(row.name),
    phone: row.phone,
    designation: row.designation,
    avatarUrl: row.avatarUrl,
    roleId: row.roleId,
    role: row.role.name,
    clientId: row.clientId,
    isPortalUser: row.isPortalUser,
    status: row.status,
    isActive: row.status === 'active',
    timezone: row.timezone,
    lastLoginAt: isoOrNull(row.lastLoginAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
