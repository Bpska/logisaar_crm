import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import type { DealStatus } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { money } from '../../common/mapping/money';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { orgRefs } from '../../common/repository/org-refs';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { CompaniesRepository } from '../companies/companies.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { UsersRepository } from '../users/users.repository';
import { toDealDto } from './deals.mapper';
import { DEAL_SEARCH_FIELDS, DEAL_SORTABLE, DealsRepository, PipelineStagesRepository } from './deals.repository';
import type { CreateDealDto, DealResponseDto, ListDealsQueryDto, MoveDealDto, PipelineSummaryQueryDto, PipelineSummaryResponseDto, UpdateDealDto } from './dto/deal.dto';
import { summarizePipeline } from './deals.forecast';

export function buildDealFilters(query: ListDealsQueryDto): Prisma.DealWhereInput {
  const and: Prisma.DealWhereInput[] = [];
  const search = buildSearchWhere(query.q, DEAL_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.pipelineId) and.push({ pipelineId: query.pipelineId });
  if (query.stageId) and.push({ stageId: { in: query.stageId } });
  if (query.status) and.push({ status: { in: query.status } });
  if (query.ownerId) and.push({ ownerId: query.ownerId === 'unassigned' ? null : query.ownerId });
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.leadId) and.push({ leadId: query.leadId });
  if (query.companyId) and.push({ companyId: query.companyId });
  if (query.serviceType) and.push({ serviceType: { in: query.serviceType } });
  const value = range(query.valueMin, query.valueMax);
  if (value) and.push({ valueInr: value });
  const expected = range(query.expectedFrom, query.expectedTo);
  if (expected) and.push({ expectedClose: expected });
  return and.length ? { AND: and } : {};
}

export interface StageFacts {
  probability: number;
  isWon: boolean;
  isLost: boolean;
}

/**
 * Pure: what moving a deal into `stage` implies. Won/lost stages close the deal
 * (timestamps set), any other stage (re)opens it and clears the close fields.
 */
export function dealStageEffects(
  stage: StageFacts,
  now: Date,
  overrides: { probability?: number; lostReason?: string | null } = {},
): { status: DealStatus; probability: number; wonAt: Date | null; lostAt: Date | null; lostReason: string | null } {
  const probability = overrides.probability ?? (stage.isWon ? 100 : stage.isLost ? 0 : stage.probability);
  if (stage.isWon) return { status: 'won', probability, wonAt: now, lostAt: null, lostReason: null };
  if (stage.isLost) return { status: 'lost', probability, wonAt: null, lostAt: now, lostReason: overrides.lostReason ?? null };
  return { status: 'open', probability, wonAt: null, lostAt: null, lostReason: null };
}

@Injectable()
export class DealsService {
  constructor(
    private readonly deals: DealsRepository,
    private readonly stages: PipelineStagesRepository,
    private readonly users: UsersRepository,
    private readonly clients: ClientsRepository,
    private readonly companies: CompaniesRepository,
    private readonly contacts: ContactsRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListDealsQueryDto): Promise<PaginatedResponse<DealResponseDto>> {
    const { rows, total } = await this.deals.findPage(user.organizationId, {
      where: buildDealFilters(query),
      ...buildListArgs(query, { sortable: DEAL_SORTABLE, defaultSort: 'position' }),
    });
    return paginate(rows.map(toDealDto), total, query);
  }

  /** Value / weighted value per stage of one pipeline (dashboard + kanban header). */
  async pipelineSummary(user: RequestUser, query: PipelineSummaryQueryDto): Promise<PipelineSummaryResponseDto> {
    const inputs = await this.deals.summaryInputs(user.organizationId, query.pipelineId, query.ownerId);
    if (!inputs) return summarizePipeline(null, [], []);
    return summarizePipeline(inputs.pipelineId, inputs.stages, inputs.deals);
  }

  async get(user: RequestUser, id: string): Promise<DealResponseDto> {
    return toDealDto(await this.deals.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateDealDto): Promise<DealResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const target = await this.resolveTarget(orgId, dto, db);
      const effects = dealStageEffects(target.stage, new Date(), { probability: dto.probability });
      const { pipelineId: _p, stageId: _s, valueInr, ...rest } = dto;
      const created = await this.deals.create(
        orgId,
        {
          ...rest,
          ...effects,
          pipelineId: target.pipelineId,
          stageId: target.stage.id,
          ownerId: dto.ownerId === undefined ? user.id : dto.ownerId,
          valueInr: money(valueInr) ?? new Prisma.Decimal(0),
          position: await this.deals.nextPosition(orgId, target.stage.id, db),
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'deal', entityId: created.id, after: created }, db);
      return toDealDto(created);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateDealDto): Promise<DealResponseDto> {
    return this.applyChange(user, id, dto);
  }

  move(user: RequestUser, id: string, dto: MoveDealDto): Promise<DealResponseDto> {
    return this.applyChange(user, id, dto);
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.deals.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'deal', entityId: id, before }, db);
    });
  }

  // ----- Internals ---------------------------------------------------------

  /** Single write path for PATCH and move: validates refs, applies stage effects, audits the diff. */
  private applyChange(user: RequestUser, id: string, dto: UpdateDealDto | MoveDealDto): Promise<DealResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.deals.findOneOrFail(orgId, id, db);
      await this.assertRefs(orgId, dto, db);
      const { stageId, valueInr, probability, lostReason, ...rest } = dto as UpdateDealDto & { stageId?: string; valueInr?: string; probability?: number; lostReason?: string | null };
      const data: Prisma.DealUncheckedUpdateInput = { ...rest, valueInr: money(valueInr) ?? undefined };
      if (stageId && stageId !== before.stageId) {
        const stage = await this.stages.findFirst(orgId, { id: stageId, pipelineId: before.pipelineId }, db);
        if (!stage) throw new BadRequestException({ message: 'stageId does not belong to the deal pipeline', details: { field: 'stageId' } });
        Object.assign(data, dealStageEffects(stage, new Date(), { probability, lostReason }), { stageId });
        if (rest.position === undefined) data.position = await this.deals.nextPosition(orgId, stageId, db);
      } else {
        if (probability !== undefined) data.probability = probability;
        if (lostReason !== undefined) data.lostReason = lostReason;
      }
      const after = await this.deals.update(orgId, id, data, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'deal', entityId: id, before, after }, db);
      return toDealDto(after);
    });
  }

  private async resolveTarget(orgId: string, dto: CreateDealDto, db: Db): Promise<{ pipelineId: string; stage: StageFacts & { id: string } }> {
    if (dto.stageId) {
      const stage = await this.stages.findFirst(orgId, { id: dto.stageId, ...(dto.pipelineId ? { pipelineId: dto.pipelineId } : {}) }, db);
      if (!stage) throw new BadRequestException({ message: 'stageId not found in this pipeline', details: { field: 'stageId' } });
      return { pipelineId: stage.pipelineId, stage };
    }
    const resolved = await this.deals.resolvePipelineStage(orgId, db, dto.pipelineId);
    if (!resolved) throw new BadRequestException({ message: 'No pipeline with an open stage is configured', details: { field: 'pipelineId' } });
    const stage = await this.stages.findOneOrFail(orgId, resolved.stageId, db);
    return { pipelineId: resolved.pipelineId, stage };
  }

  private async assertRefs(orgId: string, dto: Partial<CreateDealDto>, db: Db): Promise<void> {
    const bad = (field: string) => new BadRequestException({ message: `${field} not found`, details: { field } });
    if (dto.ownerId && !(await this.users.isAssignableStaff(orgId, dto.ownerId, db))) {
      throw new BadRequestException({ message: 'ownerId must be an active staff user of this organization', details: { field: 'ownerId' } });
    }
    if (dto.clientId && !(await this.clients.exists(orgId, dto.clientId, db))) throw bad('clientId');
    if (dto.companyId && !(await this.companies.exists(orgId, dto.companyId, db))) throw bad('companyId');
    if (dto.contactId && !(await this.contacts.exists(orgId, dto.contactId, db))) throw bad('contactId');
    if (dto.leadId && !(await orgRefs(db, orgId).lead(dto.leadId))) throw bad('leadId');
  }
}

