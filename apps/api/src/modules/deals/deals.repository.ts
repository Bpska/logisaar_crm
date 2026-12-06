import { Injectable } from '@nestjs/common';
import type { PipelineStage, Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Deals
// ---------------------------------------------------------------------------

export const DEAL_INCLUDE = {
  owner: { select: USER_REF_SELECT },
  stage: { select: { id: true, name: true, position: true, probability: true, isWon: true, isLost: true, color: true } },
  client: { select: { id: true, name: true } },
  lead: { select: { id: true, name: true } },
  company: { select: { id: true, name: true } },
  contact: { select: { id: true, firstName: true, lastName: true } },
} as const satisfies Prisma.DealInclude;

export type DealRow = Prisma.DealGetPayload<{ include: typeof DEAL_INCLUDE }>;

export const DEAL_SORTABLE = [
  'createdAt',
  'updatedAt',
  'title',
  'valueInr',
  'probability',
  'expectedClose',
  'position',
  'status',
] as const satisfies readonly (keyof Prisma.DealOrderByWithRelationInput)[];
export const DEAL_SEARCH_FIELDS = ['title'] as const satisfies readonly (keyof Prisma.DealWhereInput)[];

@Injectable()
export class DealsRepository extends BaseRepository<
  DealRow,
  Prisma.DealWhereInput,
  Prisma.DealUncheckedCreateInput,
  Prisma.DealUncheckedUpdateInput,
  Prisma.DealOrderByWithRelationInput
> {
  protected readonly entityName = 'Deal';
  protected override readonly include = DEAL_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.deal;
  }

  /** Kanban position for appending a deal at the bottom of a stage column. */
  async nextPosition(orgId: string, stageId: string, db: Db): Promise<number> {
    const agg = await db.deal.aggregate({
      where: { organizationId: orgId, deletedAt: null, stageId },
      _max: { position: true },
    });
    return (agg._max.position ?? 0) + 1000;
  }

  /** Inputs of GET /deals/pipeline-summary: the pipeline (given, else default, else oldest), its live stages and live deals. */
  async summaryInputs(orgId: string, pipelineId?: string, ownerId?: string, db: Db = this.prisma) {
    const pipeline = await db.pipeline.findFirst({
      where: { organizationId: orgId, deletedAt: null, ...(pipelineId ? { id: pipelineId } : {}) },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        stages: { where: { deletedAt: null }, orderBy: { position: 'asc' }, select: { id: true, name: true, position: true, probability: true, isWon: true, isLost: true, color: true } },
      },
    });
    if (!pipeline) return null;
    const deals = await db.deal.findMany({
      where: { organizationId: orgId, deletedAt: null, pipelineId: pipeline.id, ...(ownerId ? { ownerId } : {}) },
      select: { stageId: true, status: true, valueInr: true, probability: true },
    });
    return { pipelineId: pipeline.id, stages: pipeline.stages, deals };
  }

  /** The won stage of a pipeline (lowest position), used when a proposal acceptance closes its deal. */
  findWonStage(orgId: string, pipelineId: string, db: Db = this.prisma) {
    return db.pipelineStage.findFirst({ where: { organizationId: orgId, pipelineId, deletedAt: null, isWon: true }, orderBy: { position: 'asc' } });
  }

  /**
   * Resolves (pipelineId, stageId) for a new deal: the given pipeline (or the
   * org default, else the oldest) and the given stage (or its first open stage).
   */
  async resolvePipelineStage(
    orgId: string,
    db: Db,
    pipelineId?: string,
    stageId?: string,
  ): Promise<{ pipelineId: string; stageId: string; probability: number } | null> {
    const pipeline = await db.pipeline.findFirst({
      where: { organizationId: orgId, deletedAt: null, ...(pipelineId ? { id: pipelineId } : {}) },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        stages: {
          where: { deletedAt: null, ...(stageId ? { id: stageId } : { isWon: false, isLost: false }) },
          orderBy: { position: 'asc' },
          take: 1,
          select: { id: true, probability: true },
        },
      },
    });
    const stage = pipeline?.stages[0];
    return pipeline && stage ? { pipelineId: pipeline.id, stageId: stage.id, probability: stage.probability } : null;
  }
}

// ---------------------------------------------------------------------------
// Pipelines + stages
// ---------------------------------------------------------------------------

export const PIPELINE_INCLUDE = {
  stages: { where: { deletedAt: null }, orderBy: { position: 'asc' } },
} as const satisfies Prisma.PipelineInclude;

export type PipelineRow = Prisma.PipelineGetPayload<{ include: typeof PIPELINE_INCLUDE }>;

export const PIPELINE_SORTABLE = ['createdAt', 'name', 'isDefault'] as const satisfies readonly (keyof Prisma.PipelineOrderByWithRelationInput)[];
export const PIPELINE_SEARCH_FIELDS = ['name'] as const satisfies readonly (keyof Prisma.PipelineWhereInput)[];

@Injectable()
export class PipelinesRepository extends BaseRepository<
  PipelineRow,
  Prisma.PipelineWhereInput,
  Prisma.PipelineUncheckedCreateInput,
  Prisma.PipelineUncheckedUpdateInput,
  Prisma.PipelineOrderByWithRelationInput
> {
  protected readonly entityName = 'Pipeline';
  protected override readonly include = PIPELINE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.pipeline;
  }

  /** At most one default pipeline per organization. */
  async clearDefault(orgId: string, exceptId: string, db: Db): Promise<void> {
    await db.pipeline.updateMany({
      where: { organizationId: orgId, deletedAt: null, isDefault: true, id: { not: exceptId } },
      data: { isDefault: false },
    });
  }

  async dealCount(orgId: string, where: Prisma.DealWhereInput, db: Db): Promise<number> {
    return db.deal.count({ where: { organizationId: orgId, deletedAt: null, ...where } });
  }
}

@Injectable()
export class PipelineStagesRepository extends BaseRepository<
  PipelineStage,
  Prisma.PipelineStageWhereInput,
  Prisma.PipelineStageUncheckedCreateInput,
  Prisma.PipelineStageUncheckedUpdateInput,
  Prisma.PipelineStageOrderByWithRelationInput
> {
  protected readonly entityName = 'Pipeline stage';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.pipelineStage;
  }

  async maxPosition(orgId: string, pipelineId: string, db: Db): Promise<number> {
    const agg = await db.pipelineStage.aggregate({
      where: { organizationId: orgId, deletedAt: null, pipelineId },
      _max: { position: true },
    });
    return agg._max.position ?? -1;
  }
}

