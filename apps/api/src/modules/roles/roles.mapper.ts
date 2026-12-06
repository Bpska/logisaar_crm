import type { Permission } from '@logisaar/shared-types';
import type { RoleResponseDto } from './dto/role.dto';
import type { RoleRow } from './roles.repository';

export function toRoleDto(row: RoleRow): RoleResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    isSystem: row.isSystem,
    permissions: row.rolePermissions.map((rp) => rp.permission.key as Permission).sort(),
    userCount: row._count.users,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
