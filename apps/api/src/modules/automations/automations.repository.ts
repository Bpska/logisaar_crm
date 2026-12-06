import { Injectable } from '@nestjs/common';
import type { EntityType, Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const AUTOMATION_INCLUDE = { createdBy: { select: USER_REF_SELECT } } as const satisfies Prisma.AutomationInclude;
export type AutomationRow = Prisma.AutomationGetPayload<{ include: typeof AUTOMATION_INCLUDE }>;
export const AUTOMATION_SORTABLE = ['createdAt', 'updatedAt', 'name', 'trigger', 'isActive', 'runCount', 'lastRunAt'] as const satisfies readonly (keyof Prisma.AutomationOrderByWithRelationInput)[];
export const AUTOMATION_SEARCH_FIELDS = ['name', 'description'] as const satisfies readonly (keyof Prisma.AutomationWhereInput)[];

/** Record types an automation can run against, mapped to their Prisma delegate. */
export const AUTOMATION_ENTITY_TABLES: Partial<Record<EntityType, string>> = { lead: 'lead', client: 'client', task: 'task', invoice: 'invoice', deal: 'deal', contact: 'contact', project: 'project' };

@Injectable()
export class AutomationsRepository extends BaseRepository<
  AutomationRow,
  Prisma.AutomationWhereInput,
  Prisma.AutomationUncheckedCreateInput,
  Prisma.AutomationUncheckedUpdateInput,
  Prisma.AutomationOrderByWithRelationInput
> {
  protected readonly entityName = 'Automation';
  protected override readonly include = AUTOMATION_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.automation;
  }

  /** Snapshot of the record behind an event that carried none (tenant-scoped, JSON-safe). */
  async loadEntity(orgId: string, type: EntityType | null, id: string | null): Promise<Record<string, unknown>> {
    const table = type ? AUTOMATION_ENTITY_TABLES[type] : undefined;
    if (!table || !id) return {};
    const delegate = (this.prisma as unknown as Record<string, { findFirst(a: object): Promise<unknown> }>)[table];
    const row = await delegate?.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
    return row && typeof row === 'object' ? (JSON.parse(JSON.stringify(row)) as Record<string, unknown>) : {};
  }
}

export type AutomationRunRow = Prisma.AutomationRunGetPayload<object>;
export const AUTOMATION_RUN_SORTABLE = ['createdAt', 'startedAt', 'finishedAt', 'status'] as const satisfies readonly (keyof Prisma.AutomationRunOrderByWithRelationInput)[];

@Injectable()
export class AutomationRunsRepository extends BaseRepository<
  AutomationRunRow,
  Prisma.AutomationRunWhereInput,
  Prisma.AutomationRunUncheckedCreateInput,
  Prisma.AutomationRunUncheckedUpdateInput,
  Prisma.AutomationRunOrderByWithRelationInput
> {
  protected readonly entityName = 'Automation run';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.automationRun;
  }

  /** Atomically moves a pending run to running. False when another worker already took it. */
  async claim(orgId: string, id: string, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.automationRun.updateMany({
      where: { id, organizationId: orgId, deletedAt: null, status: 'pending' },
      data: { status: 'running', startedAt: new Date() },
    });
    return count === 1;
  }

  /** The user most recently picked by this automation's round-robin (stored in `result.assignedTo`). */
  async lastAssignedTo(orgId: string, automationId: string, db: Db = this.prisma): Promise<string | null> {
    const runs = await db.automationRun.findMany({
      where: { organizationId: orgId, automationId, deletedAt: null, status: { in: ['running', 'succeeded', 'failed'] } },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: 25,
      select: { result: true },
    });
    for (const run of runs) {
      const r = run.result;
      if (r && typeof r === 'object' && !Array.isArray(r) && typeof (r as Record<string, unknown>).assignedTo === 'string') {
        return (r as Record<string, string>).assignedTo as string;
      }
    }
    return null;
  }
}
