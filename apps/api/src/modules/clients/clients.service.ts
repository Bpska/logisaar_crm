import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ActivityLogEntryDto, PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { toUserRef } from '../../common/mapping/serialize';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { CompaniesRepository } from '../companies/companies.repository';
import { TaggablesRepository, TagsRepository } from '../tags/tags.repository';
import { UsersRepository } from '../users/users.repository';
import { ClientHealthService } from './client-health.service';
import { toClientDto, toClientOverviewDto } from './clients.mapper';
import { CLIENT_SEARCH_FIELDS, CLIENT_SORTABLE, ClientsRepository } from './clients.repository';
import type {
  ClientBulkActionDto,
  ClientBulkActionResponseDto,
  ClientHealthResponseDto,
  ClientMergeResponseDto,
  ClientOverviewResponseDto,
  ClientResponseDto,
  CreateClientDto,
  ListActivityQueryDto,
  ListClientsQueryDto,
  MergeClientDto,
  UpdateClientDto,
} from './dto/client.dto';

@Injectable()
export class ClientsService {
  constructor(
    private readonly clients: ClientsRepository,
    private readonly companies: CompaniesRepository,
    private readonly users: UsersRepository,
    private readonly tags: TagsRepository,
    private readonly taggables: TaggablesRepository,
    private readonly health: ClientHealthService,
    private readonly audit: AuditService,
    private readonly activityLog: ActivityLogService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListClientsQueryDto): Promise<PaginatedResponse<ClientResponseDto>> {
    const taggedIds = query.tagId ? await this.taggables.entityIdsForTags(user.organizationId, [query.tagId], 'client') : null;
    const where: Prisma.ClientWhereInput = {
      AND: [
        buildSearchWhere(query.q, CLIENT_SEARCH_FIELDS) ?? {},
        query.status ? { status: { in: query.status } } : {},
        query.onboardingStage ? { onboardingStage: { in: query.onboardingStage } } : {},
        query.accountManagerId ? { accountManagerId: query.accountManagerId } : {},
        query.industry ? { industry: { contains: query.industry, mode: 'insensitive' } } : {},
        taggedIds ? { id: { in: taggedIds } } : {},
      ],
    };
    const { rows, total } = await this.clients.findPage(user.organizationId, {
      where,
      ...buildListArgs(query, { sortable: CLIENT_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toClientDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ClientResponseDto> {
    return toClientDto(await this.clients.findOneOrFail(user.organizationId, id));
  }

  async overview(user: RequestUser, id: string): Promise<ClientOverviewResponseDto> {
    const client = await this.clients.findOneOrFail(user.organizationId, id);
    const stats = await this.clients.overviewStats(user.organizationId, id);
    return toClientOverviewDto(client, stats);
  }

  create(user: RequestUser, dto: CreateClientDto): Promise<ClientResponseDto> {
    return this.tx.run(async (db) => {
      await this.assertRefs(user.organizationId, dto, db);
      const created = await this.clients.create(user.organizationId, dto, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'client', entityId: created.id, after: created }, db);
      return toClientDto(created);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateClientDto): Promise<ClientResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.clients.findOneOrFail(user.organizationId, id, db);
      await this.assertRefs(user.organizationId, dto, db);
      const data: Prisma.ClientUncheckedUpdateInput = { ...dto };
      if (dto.status === 'churned' && before.status !== 'churned') data.churnedAt = new Date();
      if (dto.status && dto.status !== 'churned') data.churnedAt = null;
      const after = await this.clients.update(user.organizationId, id, data, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'client', entityId: id, before, after }, db);
      return toClientDto(after);
    });
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    await this.tx.run(async (db) => {
      const before = await this.clients.findOneOrFail(user.organizationId, id, db);
      await this.clients.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'client', entityId: id, before }, db);
    });
  }

  /** Foreign keys from the request must point inside the caller's organization. */
  private async assertRefs(orgId: string, dto: UpdateClientDto, db: Db): Promise<void> {
    if (dto.accountManagerId && !(await this.users.isAssignableStaff(orgId, dto.accountManagerId, db))) {
      throw new BadRequestException({ message: 'accountManagerId is not an active staff user', details: { field: 'accountManagerId' } });
    }
    if (dto.companyId && !(await this.companies.exists(orgId, dto.companyId, db))) {
      throw new BadRequestException({ message: 'companyId not found', details: { field: 'companyId' } });
    }
  }

  // ----- Client 360: activity, bulk actions, merge, health -----------------

  async activity(user: RequestUser, id: string, query: ListActivityQueryDto): Promise<PaginatedResponse<ActivityLogEntryDto>> {
    await this.clients.findOneOrFail(user.organizationId, id);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const { rows, total } = await this.activityLog.list(user.organizationId, 'client', id, { page, pageSize });
    return paginate(
      rows.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        actor: toUserRef(r.actor),
        entityType: r.entityType,
        entityId: r.entityId,
        action: r.action,
        description: r.description,
        metadata: r.metadata as Record<string, unknown>,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      { page, pageSize },
    );
  }

  /** `assign` sets accountManagerId, `tag` attaches an existing tag, `archive` soft-deletes. Best-effort per id. */
  async bulk(user: RequestUser, dto: ClientBulkActionDto): Promise<ClientBulkActionResponseDto> {
    const orgId = user.organizationId;
    if (dto.action === 'assign' && !dto.payload?.accountManagerId) {
      throw new BadRequestException({ message: 'payload.accountManagerId is required for the "assign" action', details: { field: 'payload.accountManagerId' } });
    }
    if (dto.action === 'tag' && !dto.payload?.tagId) {
      throw new BadRequestException({ message: 'payload.tagId is required for the "tag" action', details: { field: 'payload.tagId' } });
    }
    if (dto.action === 'assign' && !(await this.users.isAssignableStaff(orgId, dto.payload!.accountManagerId!))) {
      throw new BadRequestException({ message: 'accountManagerId is not an active staff user', details: { field: 'payload.accountManagerId' } });
    }
    if (dto.action === 'tag' && !(await this.tags.exists(orgId, dto.payload!.tagId!))) {
      throw new BadRequestException({ message: 'tagId not found', details: { field: 'payload.tagId' } });
    }

    const ids = [...new Set(dto.ids)];
    const failed: { id: string; message: string }[] = [];
    let succeeded = 0;
    for (const id of ids) {
      try {
        await this.tx.run(async (db) => {
          const before = await this.clients.findOneOrFail(orgId, id, db);
          if (dto.action === 'assign') {
            const after = await this.clients.update(orgId, id, { accountManagerId: dto.payload!.accountManagerId }, db);
            await this.audit.record({ actor: user, action: 'client.bulk_assign', entityType: 'client', entityId: id, before, after }, db);
          } else if (dto.action === 'tag') {
            const changed = await this.taggables.attach(orgId, dto.payload!.tagId!, 'client', id, db);
            if (changed) await this.audit.record({ actor: user, action: 'client.bulk_tag', entityType: 'client', entityId: id, after: { tagId: dto.payload!.tagId } }, db);
          } else {
            await this.clients.softDelete(orgId, id, db);
            await this.audit.record({ actor: user, action: 'client.bulk_archive', entityType: 'client', entityId: id, before }, db);
          }
        });
        succeeded++;
      } catch (e) {
        failed.push({ id, message: e instanceof NotFoundException ? 'Client not found' : (e as Error).message });
      }
    }
    return { action: dto.action, requested: ids.length, succeeded, failed };
  }

  /** Moves the source client's projects/invoices/contacts/conversations onto this client, then soft-deletes it. */
  merge(user: RequestUser, targetId: string, dto: MergeClientDto): Promise<ClientMergeResponseDto> {
    const orgId = user.organizationId;
    if (dto.sourceClientId === targetId) {
      throw new BadRequestException({ message: 'sourceClientId must differ from the target client', details: { field: 'sourceClientId' } });
    }
    return this.tx.run(async (db) => {
      await this.clients.findOneOrFail(orgId, targetId, db);
      const source = await this.clients.findOneOrFail(orgId, dto.sourceClientId, db);
      const moved = await this.clients.reassignForMerge(orgId, source.id, targetId, db);
      await this.clients.softDelete(orgId, source.id, db);
      await this.audit.record({
        actor: user,
        action: 'client.merge',
        entityType: 'client',
        entityId: targetId,
        before: { sourceClientId: source.id },
        after: { ...moved },
      }, db);
      await this.activityLog.log(
        {
          actor: user,
          organizationId: orgId,
          entityType: 'client',
          entityId: targetId,
          action: 'client.merged',
          description: `Merged "${source.name}" into this client`,
          metadata: { sourceClientId: source.id, ...moved },
        },
        db,
      );
      return { targetClientId: targetId, sourceClientId: source.id, ...moved };
    });
  }

  async recalculateHealth(user: RequestUser, id: string): Promise<ClientHealthResponseDto> {
    await this.clients.findOneOrFail(user.organizationId, id);
    const healthScore = await this.health.recalculate(user.organizationId, id);
    return { clientId: id, healthScore };
  }
}
