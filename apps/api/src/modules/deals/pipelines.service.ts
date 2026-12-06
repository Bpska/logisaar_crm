import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { toPipelineDto, toStageDto } from './deals.mapper';
import { PIPELINE_SEARCH_FIELDS, PIPELINE_SORTABLE, PipelineStagesRepository, PipelinesRepository } from './deals.repository';
import type {
  CreatePipelineDto,
  ListPipelinesQueryDto,
  PipelineResponseDto,
  PipelineStageResponseDto,
  ReorderStagesDto,
  StageInputDto,
  UpdatePipelineDto,
  UpdateStageDto,
} from './dto/deal.dto';

const DEFAULT_STAGES: StageInputDto[] = [
  { name: 'New', probability: 10 },
  { name: 'Discovery', probability: 25 },
  { name: 'Proposal', probability: 50 },
  { name: 'Negotiation', probability: 75 },
  { name: 'Won', probability: 100, isWon: true },
  { name: 'Lost', probability: 0, isLost: true },
];

function assertStageFlags(stage: { isWon?: boolean; isLost?: boolean }): void {
  if (stage.isWon && stage.isLost) {
    throw new BadRequestException({ message: 'A stage cannot be both won and lost', details: { field: 'isWon' } });
  }
}

@Injectable()
export class PipelinesService {
  constructor(
    private readonly pipelines: PipelinesRepository,
    private readonly stages: PipelineStagesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListPipelinesQueryDto): Promise<PaginatedResponse<PipelineResponseDto>> {
    const { rows, total } = await this.pipelines.findPage(user.organizationId, {
      where: buildSearchWhere(query.q, PIPELINE_SEARCH_FIELDS) ?? {},
      ...buildListArgs(query, { sortable: PIPELINE_SORTABLE, defaultSort: '-isDefault,createdAt' }),
    });
    return paginate(rows.map(toPipelineDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<PipelineResponseDto> {
    return toPipelineDto(await this.pipelines.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreatePipelineDto): Promise<PipelineResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const stageInputs = dto.stages?.length ? dto.stages : DEFAULT_STAGES;
      stageInputs.forEach(assertStageFlags);
      const created = await this.pipelines.create(orgId, { name: dto.name, isDefault: dto.isDefault ?? false }, db);
      for (const [position, s] of stageInputs.entries()) {
        await this.stages.create(
          orgId,
          { pipelineId: created.id, name: s.name, position, probability: s.isWon ? 100 : s.isLost ? 0 : (s.probability ?? 0), isWon: s.isWon ?? false, isLost: s.isLost ?? false, color: s.color },
          db,
        );
      }
      if (created.isDefault) await this.pipelines.clearDefault(orgId, created.id, db);
      const full = await this.pipelines.findOneOrFail(orgId, created.id, db);
      await this.audit.record({ actor: user, action: 'pipeline.create', entityType: null, entityId: created.id, after: full }, db);
      return toPipelineDto(full);
    });
  }

  update(user: RequestUser, id: string, dto: UpdatePipelineDto): Promise<PipelineResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.pipelines.findOneOrFail(orgId, id, db);
      const after = await this.pipelines.update(orgId, id, dto, db);
      if (dto.isDefault) await this.pipelines.clearDefault(orgId, id, db);
      await this.audit.record({ actor: user, action: 'pipeline.update', entityType: null, entityId: id, before, after }, db);
      return toPipelineDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.pipelines.findOneOrFail(orgId, id, db);
      if ((await this.pipelines.dealCount(orgId, { pipelineId: id }, db)) > 0) {
        throw new ConflictException('Pipeline still has deals; move or delete them first');
      }
      for (const stage of before.stages) await this.stages.softDelete(orgId, stage.id, db);
      await this.pipelines.softDelete(orgId, id, db);
      await this.audit.record({ actor: user, action: 'pipeline.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Stages ------------------------------------------------------------

  addStage(user: RequestUser, pipelineId: string, dto: StageInputDto): Promise<PipelineStageResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.pipelines.findOneOrFail(orgId, pipelineId, db);
      assertStageFlags(dto);
      const position = (await this.stages.maxPosition(orgId, pipelineId, db)) + 1;
      const created = await this.stages.create(
        orgId,
        { pipelineId, name: dto.name, position, probability: dto.isWon ? 100 : dto.isLost ? 0 : (dto.probability ?? 0), isWon: dto.isWon ?? false, isLost: dto.isLost ?? false, color: dto.color },
        db,
      );
      await this.audit.record({ actor: user, action: 'pipeline.stage_create', entityType: null, entityId: created.id, after: created }, db);
      return toStageDto(created);
    });
  }

  updateStage(user: RequestUser, pipelineId: string, stageId: string, dto: UpdateStageDto): Promise<PipelineStageResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.requireStage(orgId, pipelineId, stageId, db);
      assertStageFlags({ isWon: dto.isWon ?? before.isWon, isLost: dto.isLost ?? before.isLost });
      const after = await this.stages.update(orgId, stageId, dto, db);
      await this.audit.record({ actor: user, action: 'pipeline.stage_update', entityType: null, entityId: stageId, before, after }, db);
      return toStageDto(after);
    });
  }

  removeStage(user: RequestUser, pipelineId: string, stageId: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.requireStage(orgId, pipelineId, stageId, db);
      if ((await this.pipelines.dealCount(orgId, { stageId }, db)) > 0) {
        throw new ConflictException('Stage still has deals; move them to another stage first');
      }
      const before = await this.stages.softDelete(orgId, stageId, db);
      await this.audit.record({ actor: user, action: 'pipeline.stage_delete', entityType: null, entityId: stageId, before }, db);
    });
  }

  reorderStages(user: RequestUser, pipelineId: string, dto: ReorderStagesDto): Promise<PipelineResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const pipeline = await this.pipelines.findOneOrFail(orgId, pipelineId, db);
      const live = new Set(pipeline.stages.map((s) => s.id));
      if (dto.stageIds.length !== live.size || new Set(dto.stageIds).size !== live.size || !dto.stageIds.every((s) => live.has(s))) {
        throw new BadRequestException({ message: 'stageIds must list every stage of the pipeline exactly once', details: { field: 'stageIds' } });
      }
      for (const [position, stageId] of dto.stageIds.entries()) await this.stages.update(orgId, stageId, { position }, db);
      const after = await this.pipelines.findOneOrFail(orgId, pipelineId, db);
      await this.audit.record({ actor: user, action: 'pipeline.reorder_stages', entityType: null, entityId: pipelineId, before: { order: pipeline.stages.map((s) => s.id).join(',') }, after: { order: dto.stageIds.join(',') } }, db);
      return toPipelineDto(after);
    });
  }

  private async requireStage(orgId: string, pipelineId: string, stageId: string, db: Db) {
    const stage = await this.stages.findFirst(orgId, { id: stageId, pipelineId }, db);
    if (!stage) throw new NotFoundException({ message: 'Pipeline stage not found', details: { id: stageId } });
    return stage;
  }
}
