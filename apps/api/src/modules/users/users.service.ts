import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { RolesRepository } from '../roles/roles.repository';
import type { CreateUserDto, ListUsersQueryDto, UpdateUserDto, UserResponseDto } from './dto/user.dto';
import { toUserDto } from './users.mapper';
import { USER_SEARCH_FIELDS, USER_SORTABLE, UsersRepository } from './users.repository';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly roles: RolesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListUsersQueryDto): Promise<PaginatedResponse<UserResponseDto>> {
    const where: Prisma.UserWhereInput = {
      AND: [
        buildSearchWhere(query.q, USER_SEARCH_FIELDS) ?? {},
        query.roleId ? { roleId: query.roleId } : {},
        query.status ? { status: { in: query.status } } : {},
        query.isPortalUser !== undefined ? { isPortalUser: query.isPortalUser } : {},
      ],
    };
    const { rows, total } = await this.users.findPage(user.organizationId, {
      where,
      ...buildListArgs(query, { sortable: USER_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toUserDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<UserResponseDto> {
    return toUserDto(await this.users.findOneOrFail(user.organizationId, id));
  }

  async create(user: RequestUser, dto: CreateUserDto): Promise<UserResponseDto> {
    await this.roles.findOneOrFail(user.organizationId, dto.roleId);
    if (dto.isPortalUser && !dto.clientId) throw new BadRequestException('clientId is required for portal users');
    const { password, ...rest } = dto;
    const passwordHash = await bcrypt.hash(password, 10);
    return this.tx.run(async (db) => {
      const created = await this.users.create(user.organizationId, { ...rest, passwordHash }, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'user', entityId: created.id, after: created }, db);
      return toUserDto(created);
    });
  }

  async update(user: RequestUser, id: string, dto: UpdateUserDto): Promise<UserResponseDto> {
    const before = await this.users.findOneOrFail(user.organizationId, id);
    if (dto.roleId) await this.roles.findOneOrFail(user.organizationId, dto.roleId);
    if (id === user.id && dto.status && dto.status !== 'active') {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    const { password, ...rest } = dto;
    const data: Prisma.UserUncheckedUpdateInput = { ...rest };
    if (password) {
      data.passwordHash = await bcrypt.hash(password, 10);
      data.refreshTokenHash = null; // sign out other sessions
    }
    if (dto.status && dto.status !== 'active') data.refreshTokenHash = null;
    return this.tx.run(async (db) => {
      const after = await this.users.update(user.organizationId, id, data, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'user', entityId: id, before, after }, db);
      return toUserDto(after);
    });
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    if (id === user.id) throw new ConflictException('You cannot delete your own account');
    const before = await this.users.findOneOrFail(user.organizationId, id);
    await this.tx.run(async (db) => {
      await this.users.update(user.organizationId, id, { deletedAt: new Date(), refreshTokenHash: null, status: 'deactivated' }, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'user', entityId: id, before }, db);
    });
  }
}
