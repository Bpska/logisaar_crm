import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { UsersRepository } from '../users/users.repository';
import type { CreateTeamDto, ListTeamsQueryDto, TeamResponseDto, UpdateTeamDto } from './dto/team.dto';
import { toTeamDto } from './teams.mapper';
import { TEAM_SORTABLE, TeamsRepository } from './teams.repository';

@Injectable()
export class TeamsService {
  constructor(
    private readonly teams: TeamsRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListTeamsQueryDto): Promise<PaginatedResponse<TeamResponseDto>> {
    const { rows, total } = await this.teams.findPage(user.organizationId, {
      where: buildSearchWhere(query.q, ['name'] as const),
      ...buildListArgs(query, { sortable: TEAM_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toTeamDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<TeamResponseDto> {
    return toTeamDto(await this.teams.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateTeamDto): Promise<TeamResponseDto> {
    const { memberIds, ...data } = dto;
    return this.tx.run(async (db) => {
      await this.assertStaff(user.organizationId, [...(memberIds ?? []), ...(data.leadId ? [data.leadId] : [])], db);
      const team = await this.teams.create(user.organizationId, data, db);
      if (memberIds) await this.teams.replaceMembers(user.organizationId, team.id, memberIds, db);
      const after = await this.teams.findOneOrFail(user.organizationId, team.id, db);
      await this.audit.record({ actor: user, action: 'team.create', entityType: null, entityId: team.id, after }, db);
      return toTeamDto(after);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateTeamDto): Promise<TeamResponseDto> {
    const { memberIds, ...data } = dto;
    return this.tx.run(async (db) => {
      const before = await this.teams.findOneOrFail(user.organizationId, id, db);
      await this.assertStaff(user.organizationId, [...(memberIds ?? []), ...(data.leadId ? [data.leadId] : [])], db);
      await this.teams.update(user.organizationId, id, data, db);
      if (memberIds) await this.teams.replaceMembers(user.organizationId, id, memberIds, db);
      const after = await this.teams.findOneOrFail(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'team.update', entityType: null, entityId: id, before, after }, db);
      return toTeamDto(after);
    });
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    await this.tx.run(async (db) => {
      const before = await this.teams.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'team.delete', entityType: null, entityId: id, before }, db);
    });
  }

  private async assertStaff(orgId: string, userIds: string[], db: Db): Promise<void> {
    const unique = [...new Set(userIds)];
    if (!unique.length) return;
    const found = await this.users.count(orgId, { id: { in: unique }, isPortalUser: false }, db);
    if (found !== unique.length) throw new BadRequestException('One or more users are not staff of this organization');
  }
}
