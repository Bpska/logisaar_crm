import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export const PROJECT_INCLUDE = {
  client: { select: { id: true, name: true } },
  service: { select: { id: true, name: true, type: true } },
  manager: { select: USER_REF_SELECT },
  members: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, include: { user: { select: USER_REF_SELECT } } },
} as const satisfies Prisma.ProjectInclude;

export type ProjectRow = Prisma.ProjectGetPayload<{ include: typeof PROJECT_INCLUDE }>;

export const PROJECT_SORTABLE = [
  'createdAt',
  'updatedAt',
  'name',
  'code',
  'status',
  'priority',
  'startDate',
  'dueDate',
  'progressPercent',
  'budget',
] as const satisfies readonly (keyof Prisma.ProjectOrderByWithRelationInput)[];
export const PROJECT_SEARCH_FIELDS = ['name', 'code', 'description'] as const satisfies readonly (keyof Prisma.ProjectWhereInput)[];

export interface ProgressInputs {
  tasksTotal: number;
  tasksDone: number;
  milestonesTotal: number;
  milestonesCompleted: number;
}

export interface TaskBlueprintRow {
  milestoneId: string | null;
  title: string;
  description: string | null;
  priority: Prisma.TaskUncheckedCreateInput['priority'];
  estimateHours: Prisma.Decimal | null;
  dueDate: Date;
  checklist: Prisma.InputJsonValue;
  labels: string[];
  position: number;
}

@Injectable()
export class ProjectsRepository extends BaseRepository<
  ProjectRow,
  Prisma.ProjectWhereInput,
  Prisma.ProjectUncheckedCreateInput,
  Prisma.ProjectUncheckedUpdateInput,
  Prisma.ProjectOrderByWithRelationInput
> {
  protected readonly entityName = 'Project';
  protected override readonly include = PROJECT_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.project;
  }

  /** Counts that feed `computeProjectProgress` (live rows only, tenant-scoped). */
  async progressInputs(orgId: string, projectId: string, db: Db = this.prisma): Promise<ProgressInputs> {
    const live = { organizationId: orgId, deletedAt: null, projectId };
    const [tasksTotal, tasksDone, milestonesTotal, milestonesCompleted] = await Promise.all([
      db.task.count({ where: live }),
      db.task.count({ where: { ...live, status: 'done' } }),
      db.milestone.count({ where: live }),
      db.milestone.count({ where: { ...live, status: 'completed' } }),
    ]);
    return { tasksTotal, tasksDone, milestonesTotal, milestonesCompleted };
  }

  /** Bulk-inserts the tasks of a template into a new project. */
  async createTasks(orgId: string, projectId: string, createdById: string, rows: TaskBlueprintRow[], db: Db): Promise<number> {
    if (rows.length === 0) return 0;
    const res = await db.task.createMany({
      data: rows.map((r) => ({ ...r, organizationId: orgId, projectId, createdById, status: 'todo' as const })),
    });
    return res.count;
  }

  /** Tasks (+ dependency edges) and milestones shaped for the Gantt view. Tenant-scoped. */
  async ganttData(orgId: string, projectId: string, db: Db = this.prisma) {
    const [tasks, milestones, edges] = await Promise.all([
      db.task.findMany({
        where: { organizationId: orgId, deletedAt: null, projectId },
        select: { id: true, title: true, milestoneId: true, startDate: true, dueDate: true, status: true },
        orderBy: [{ startDate: { sort: 'asc', nulls: 'last' } }, { dueDate: { sort: 'asc', nulls: 'last' } }],
      }),
      db.milestone.findMany({
        where: { organizationId: orgId, deletedAt: null, projectId },
        select: { id: true, name: true, dueDate: true, status: true },
        orderBy: { position: 'asc' },
      }),
      db.taskDependency.findMany({
        where: { organizationId: orgId, deletedAt: null, task: { projectId, deletedAt: null } },
        select: { taskId: true, dependsOnId: true },
      }),
    ]);
    const dependsOnByTask = new Map<string, string[]>();
    for (const e of edges) {
      const list = dependsOnByTask.get(e.taskId);
      if (list) list.push(e.dependsOnId);
      else dependsOnByTask.set(e.taskId, [e.dependsOnId]);
    }
    return { tasks, milestones, dependsOnByTask };
  }

  /** Tasks due + milestones due within [from, to). Tenant-scoped. */
  async calendarData(orgId: string, projectId: string, from: Date, to: Date, db: Db = this.prisma) {
    const [tasks, milestones] = await Promise.all([
      db.task.findMany({
        where: { organizationId: orgId, deletedAt: null, projectId, dueDate: { gte: from, lt: to } },
        select: { id: true, title: true, dueDate: true, status: true },
      }),
      db.milestone.findMany({
        where: { organizationId: orgId, deletedAt: null, projectId, dueDate: { gte: from, lt: to } },
        select: { id: true, name: true, dueDate: true, status: true },
      }),
    ]);
    return { tasks, milestones };
  }
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------

export type MilestoneRow = Prisma.MilestoneGetPayload<object>;

export const MILESTONE_SORTABLE = ['dueDate', 'position', 'createdAt', 'name', 'status'] as const satisfies readonly (keyof Prisma.MilestoneOrderByWithRelationInput)[];
export const MILESTONE_SEARCH_FIELDS = ['name', 'description'] as const satisfies readonly (keyof Prisma.MilestoneWhereInput)[];

@Injectable()
export class MilestonesRepository extends BaseRepository<
  MilestoneRow,
  Prisma.MilestoneWhereInput,
  Prisma.MilestoneUncheckedCreateInput,
  Prisma.MilestoneUncheckedUpdateInput,
  Prisma.MilestoneOrderByWithRelationInput
> {
  protected readonly entityName = 'Milestone';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.milestone;
  }

  async nextPosition(orgId: string, projectId: string, db: Db): Promise<number> {
    const agg = await db.milestone.aggregate({
      where: { organizationId: orgId, deletedAt: null, projectId },
      _max: { position: true },
    });
    return (agg._max.position ?? -1) + 1;
  }
}

// ---------------------------------------------------------------------------
// Weekly update drafts
// ---------------------------------------------------------------------------

export type WeeklyUpdateDraftRow = Prisma.WeeklyUpdateDraftGetPayload<object>;
export const WEEKLY_UPDATE_DRAFT_SORTABLE = ['createdAt'] as const satisfies readonly (keyof Prisma.WeeklyUpdateDraftOrderByWithRelationInput)[];

@Injectable()
export class WeeklyUpdateDraftsRepository extends BaseRepository<
  WeeklyUpdateDraftRow,
  Prisma.WeeklyUpdateDraftWhereInput,
  Prisma.WeeklyUpdateDraftUncheckedCreateInput,
  Prisma.WeeklyUpdateDraftUncheckedUpdateInput,
  Prisma.WeeklyUpdateDraftOrderByWithRelationInput
> {
  protected readonly entityName = 'Weekly update draft';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.weeklyUpdateDraft;
  }
}

// ---------------------------------------------------------------------------
// Project members
// ---------------------------------------------------------------------------

export const PROJECT_MEMBER_INCLUDE = {
  user: { select: USER_REF_SELECT },
} as const satisfies Prisma.ProjectMemberInclude;

export type ProjectMemberRow = Prisma.ProjectMemberGetPayload<{ include: typeof PROJECT_MEMBER_INCLUDE }>;

@Injectable()
export class ProjectMembersRepository extends BaseRepository<
  ProjectMemberRow,
  Prisma.ProjectMemberWhereInput,
  Prisma.ProjectMemberUncheckedCreateInput,
  Prisma.ProjectMemberUncheckedUpdateInput,
  Prisma.ProjectMemberOrderByWithRelationInput
> {
  protected readonly entityName = 'Project member';
  protected override readonly include = PROJECT_MEMBER_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.projectMember;
  }

  /**
   * (project, user) is unique including soft-deleted rows, so a removed member
   * is restored instead of inserted again.
   */
  async addOrRestore(orgId: string, projectId: string, userId: string, role: string | null, db: Db): Promise<ProjectMemberRow> {
    const existing = await db.projectMember.findFirst({ where: { organizationId: orgId, projectId, userId } });
    if (!existing) return this.create(orgId, { projectId, userId, role }, db);
    return db.projectMember.update({
      where: { id: existing.id },
      data: { deletedAt: null, ...(role !== null ? { role } : {}) },
      include: PROJECT_MEMBER_INCLUDE,
    });
  }
}
