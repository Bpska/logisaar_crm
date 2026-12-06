import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const ROLE_INCLUDE = {
  rolePermissions: { where: { deletedAt: null }, select: { permission: { select: { id: true, key: true } } } },
  _count: { select: { users: { where: { deletedAt: null } } } },
} as const satisfies Prisma.RoleInclude;

export type RoleRow = Prisma.RoleGetPayload<{ include: typeof ROLE_INCLUDE }>;

export const ROLE_SORTABLE = ['name', 'createdAt'] as const satisfies readonly (keyof Prisma.RoleOrderByWithRelationInput)[];

@Injectable()
export class RolesRepository extends BaseRepository<
  RoleRow,
  Prisma.RoleWhereInput,
  Prisma.RoleUncheckedCreateInput,
  Prisma.RoleUncheckedUpdateInput,
  Prisma.RoleOrderByWithRelationInput
> {
  protected readonly entityName = 'Role';
  protected override readonly include = ROLE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.role;
  }

  /** Global permission catalogue (not tenant-scoped). */
  listPermissionCatalogue(db?: Db) {
    return (db ?? this.prisma).permission.findMany({
      where: { deletedAt: null },
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
      select: { id: true, key: true, resource: true, action: true, description: true },
    });
  }

  /** Resolves permission ids to keys (unknown ids are dropped). */
  async keysForIds(ids: string[], db?: Db): Promise<string[]> {
    if (!ids.length) return [];
    const rows = await (db ?? this.prisma).permission.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { key: true } });
    return rows.map((r) => r.key);
  }

  /**
   * Replaces the role's permission set. role_permissions is a pure join table,
   * so rows are hard-deleted here (soft-deleting would collide with the
   * (role_id, permission_id) unique constraint on re-grant).
   */
  async replacePermissions(orgId: string, roleId: string, keys: string[], db: Db): Promise<void> {
    const perms = await db.permission.findMany({ where: { key: { in: keys }, deletedAt: null }, select: { id: true } });
    await db.rolePermission.deleteMany({ where: { organizationId: orgId, roleId } });
    if (perms.length > 0) {
      await db.rolePermission.createMany({
        data: perms.map((p) => ({ organizationId: orgId, roleId, permissionId: p.id })),
      });
    }
  }
}
