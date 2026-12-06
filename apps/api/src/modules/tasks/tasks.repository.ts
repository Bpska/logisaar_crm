import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';
import type { PositionedItem } from './tasks.position';

export const TASK_INCLUDE = {
  project: { select: { id: true, name: true } },
  assignee: { select: USER_REF_SELECT },
} as const satisfies Prisma.TaskInclude;

export type TaskRow = Prisma.TaskGetPayload<{ include: typeof TASK_INCLUDE }>;

export const TASK_SORTABLE = [
  'createdAt',
  'updatedAt',
  'title',
  'status',
  'priority',
  'startDate',
  'dueDate',
  'completedAt',
  'position',
] as const satisfies readonly (keyof Prisma.TaskOrderByWithRelationInput)[];
export const TASK_SEARCH_FIELDS = ['title', 'description'] as const satisfies readonly (keyof Prisma.TaskWhereInput)[];

@Injectable()
export class TasksRepository extends BaseRepository<
  TaskRow,
  Prisma.TaskWhereInput,
  Prisma.TaskUncheckedCreateInput,
  Prisma.TaskUncheckedUpdateInput,
  Prisma.TaskOrderByWithRelationInput
> {
  protected readonly entityName = 'Task';
  protected override readonly include = TASK_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.task;
  }

  /** Live tasks of one kanban column (same project + status), ordered. */
  async column(orgId: string, projectId: string | null, status: TaskRow['status'], db: Db): Promise<PositionedItem[]> {
    return db.task.findMany({
      where: { organizationId: orgId, deletedAt: null, projectId, status },
      select: { id: true, position: true },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
  }

  async maxPosition(orgId: string, projectId: string | null, status: TaskRow['status'], db: Db): Promise<number | null> {
    const agg = await db.task.aggregate({
      where: { organizationId: orgId, deletedAt: null, projectId, status },
      _max: { position: true },
    });
    return agg._max.position;
  }

  /** Persists several positions (tenant-scoped). */
  async setPositions(orgId: string, items: readonly PositionedItem[], db: Db): Promise<void> {
    await Promise.all(
      items.map((i) =>
        db.task.updateMany({ where: { id: i.id, organizationId: orgId, deletedAt: null }, data: { position: i.position } }),
      ),
    );
  }

  /** Ancestor ids of a task (nearest first), capped to guard against corrupt cycles. */
  async ancestorIds(orgId: string, taskId: string, db: Db, limit = 25): Promise<string[]> {
    const out: string[] = [];
    let current: string | null = taskId;
    while (current && out.length < limit) {
      const row: { parentTaskId: string | null } | null = await db.task.findFirst({
        where: { id: current, organizationId: orgId, deletedAt: null },
        select: { parentTaskId: true },
      });
      current = row?.parentTaskId ?? null;
      if (current) out.push(current);
    }
    return out;
  }

  /** Open tasks of one assignee, soonest due first (dashboard / mine). */
  openForAssignee(orgId: string, assigneeId: string, take: number, db?: Db): Promise<TaskRow[]> {
    return this.findMany(
      orgId,
      {
        where: { assigneeId, status: { not: 'done' } },
        orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { priority: 'desc' }, { id: 'asc' }],
        take,
      },
      db,
    );
  }
}

// ---------------------------------------------------------------------------
// Dependencies
// ---------------------------------------------------------------------------

export const TASK_DEPENDENCY_SELECT = { id: true, taskId: true, dependsOnId: true } as const satisfies Prisma.TaskDependencySelect;

@Injectable()
export class TaskDependenciesRepository extends BaseRepository<
  Prisma.TaskDependencyGetPayload<object>,
  Prisma.TaskDependencyWhereInput,
  Prisma.TaskDependencyUncheckedCreateInput,
  Prisma.TaskDependencyUncheckedUpdateInput,
  Prisma.TaskDependencyOrderByWithRelationInput
> {
  protected readonly entityName = 'Task dependency';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.taskDependency;
  }

  /** Every live dependency edge in the org (small org-scoped graph; used for cycle detection). */
  async allEdges(orgId: string, db: Db): Promise<{ taskId: string; dependsOnId: string }[]> {
    return db.taskDependency.findMany({ where: { organizationId: orgId, deletedAt: null }, select: TASK_DEPENDENCY_SELECT });
  }

  /** Dependencies of one task: the tasks it depends on, with their status for the "blocked" check. */
  dependenciesOf(orgId: string, taskId: string, db?: Db) {
    return (db ?? this.prisma).taskDependency.findMany({
      where: { organizationId: orgId, deletedAt: null, taskId },
      include: { dependsOn: { select: { id: true, title: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Tasks that depend on this one ("dependents"). */
  dependentsOf(orgId: string, taskId: string, db?: Db) {
    return (db ?? this.prisma).taskDependency.findMany({
      where: { organizationId: orgId, deletedAt: null, dependsOnId: taskId },
      include: { task: { select: { id: true, title: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Create-or-restore: the (taskId, dependsOnId) pair is unique at the DB level even across
   * soft-deleted rows, so re-adding a dependency that was previously removed must restore the
   * existing row (clearing deletedAt) rather than insert a new one (which would hit the unique index).
   */
  async upsertEdge(orgId: string, taskId: string, dependsOnId: string, db: Db) {
    return db.taskDependency.upsert({
      where: { taskId_dependsOnId: { taskId, dependsOnId } },
      create: { organizationId: orgId, taskId, dependsOnId },
      update: { deletedAt: null },
    });
  }

  async softDeleteByPair(orgId: string, taskId: string, dependsOnId: string, db: Db): Promise<boolean> {
    const res = await db.taskDependency.updateMany({
      where: { organizationId: orgId, taskId, dependsOnId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return res.count > 0;
  }
}

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

export const TASK_COMMENT_INCLUDE = {
  author: { select: USER_REF_SELECT },
} as const satisfies Prisma.TaskCommentInclude;

export type TaskCommentRow = Prisma.TaskCommentGetPayload<{ include: typeof TASK_COMMENT_INCLUDE }>;

export const TASK_COMMENT_SORTABLE = ['createdAt'] as const satisfies readonly (keyof Prisma.TaskCommentOrderByWithRelationInput)[];

@Injectable()
export class TaskCommentsRepository extends BaseRepository<
  TaskCommentRow,
  Prisma.TaskCommentWhereInput,
  Prisma.TaskCommentUncheckedCreateInput,
  Prisma.TaskCommentUncheckedUpdateInput,
  Prisma.TaskCommentOrderByWithRelationInput
> {
  protected readonly entityName = 'Task comment';
  protected override readonly include = TASK_COMMENT_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.taskComment;
  }
}
