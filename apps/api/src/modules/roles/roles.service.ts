import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { PERMISSIONS } from '@logisaar/shared-types';
import type { PaginatedResponse, Permission } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type {
  CreateRoleDto,
  ListRolesQueryDto,
  PermissionResponseDto,
  RolePermissionsResponseDto,
  RoleResponseDto,
  SetRolePermissionsDto,
  UpdateRoleDto,
} from './dto/role.dto';
import { toRoleDto } from './roles.mapper';
import type { RoleRow } from './roles.repository';
import { ROLE_SORTABLE, RolesRepository } from './roles.repository';

@Injectable()
export class RolesService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListRolesQueryDto): Promise<PaginatedResponse<RoleResponseDto>> {
    const { rows, total } = await this.roles.findPage(user.organizationId, {
      where: buildSearchWhere(query.q, ['name', 'description'] as const),
      ...buildListArgs(query, { sortable: ROLE_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toRoleDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<RoleResponseDto> {
    return toRoleDto(await this.roles.findOneOrFail(user.organizationId, id));
  }

  permissionCatalogue(): Promise<PermissionResponseDto[]> {
    return this.roles.listPermissionCatalogue();
  }

  async create(user: RequestUser, dto: CreateRoleDto): Promise<RoleResponseDto> {
    return this.tx.run(async (db) => {
      const role = await this.roles.create(
        user.organizationId,
        { name: dto.name, description: dto.description, isSystem: false },
        db,
      );
      if (dto.permissions?.length) await this.roles.replacePermissions(user.organizationId, role.id, dto.permissions, db);
      const after = await this.roles.findOneOrFail(user.organizationId, role.id, db);
      await this.audit.record({ actor: user, action: 'role.create', entityType: null, entityId: role.id, after: snapshot(after) }, db);
      return toRoleDto(after);
    });
  }

  async update(user: RequestUser, id: string, dto: UpdateRoleDto): Promise<RoleResponseDto> {
    const before = this.assertMutable(await this.roles.findOneOrFail(user.organizationId, id));
    return this.tx.run(async (db) => {
      await this.roles.update(user.organizationId, id, { name: dto.name, description: dto.description }, db);
      if (dto.permissions) await this.roles.replacePermissions(user.organizationId, id, dto.permissions, db);
      const after = await this.roles.findOneOrFail(user.organizationId, id, db);
      await this.audit.record(
        { actor: user, action: 'role.update', entityType: null, entityId: id, before: snapshot(before), after: snapshot(after) },
        db,
      );
      return toRoleDto(after);
    });
  }

  async getPermissions(user: RequestUser, id: string): Promise<RolePermissionsResponseDto> {
    const role = await this.roles.findOneOrFail(user.organizationId, id);
    return {
      roleId: role.id,
      roleName: role.name,
      isSystem: role.isSystem,
      editable: canEditPermissions(user, role),
      permissionIds: role.rolePermissions.map((rp) => rp.permission.id).sort(),
      permissions: role.rolePermissions.map((rp) => rp.permission.key as Permission).sort(),
    };
  }

  /**
   * Matrix save. Custom roles: any `roles:manage` holder. System roles: only the Super Admin
   * (a user holding the `owner` role), and never the owner role itself (lock-out protection).
   */
  async setPermissions(user: RequestUser, id: string, dto: SetRolePermissionsDto): Promise<RoleResponseDto> {
    const before = await this.roles.findOneOrFail(user.organizationId, id);
    if (!canEditPermissions(user, before)) {
      throw new ForbiddenException(before.name === 'owner' ? 'The owner role always keeps every permission' : 'System roles can only be changed by the Super Admin (owner)');
    }
    if (!dto.permissionIds && !dto.permissions) {
      throw new BadRequestException({ message: 'Send permissionIds or permissions', details: { field: 'permissionIds' } });
    }
    return this.tx.run(async (db) => {
      const fromIds = await this.roles.keysForIds(dto.permissionIds ?? [], db);
      if (dto.permissionIds && fromIds.length !== dto.permissionIds.length) {
        throw new BadRequestException({ message: 'Unknown permission id', details: { field: 'permissionIds' } });
      }
      const keys = [...new Set([...fromIds, ...(dto.permissions ?? [])])].filter((k) => KNOWN.has(k));
      await this.roles.replacePermissions(user.organizationId, id, keys, db);
      const after = await this.roles.findOneOrFail(user.organizationId, id, db);
      await this.audit.record(
        { actor: user, action: 'role.permissions', entityType: null, entityId: id, before: snapshot(before), after: snapshot(after) },
        db,
      );
      return toRoleDto(after);
    });
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const role = this.assertMutable(await this.roles.findOneOrFail(user.organizationId, id));
    if (role._count.users > 0) throw new ConflictException('Role is still assigned to users');
    await this.tx.run(async (db) => {
      await this.roles.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'role.delete', entityType: null, entityId: id, before: snapshot(role) }, db);
    });
  }

  private assertMutable(role: RoleRow): RoleRow {
    if (role.isSystem) throw new ForbiddenException('System roles are immutable');
    return role;
  }
}

const KNOWN = new Set<string>(PERMISSIONS);

/** Pure: may `user` edit this role's permission set? (System roles: Super Admin = owner only.) */
export function canEditPermissions(user: Pick<RequestUser, 'roleName' | 'permissions'>, role: Pick<RoleRow, 'isSystem' | 'name'>): boolean {
  if (!user.permissions.includes('roles:manage')) return false;
  if (role.name === 'owner') return false;
  return role.isSystem ? user.roleName === 'owner' : true;
}

/** Audit snapshot with the permission list flattened (relations are otherwise skipped). */
function snapshot(role: RoleRow) {
  const { rolePermissions, _count, ...scalars } = role;
  void _count;
  return { ...scalars, permissions: rolePermissions.map((rp) => rp.permission.key).sort().join(',') };
}
