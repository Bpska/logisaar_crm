import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';
import type { RateGroup } from './time-entries.calc';

export const TIME_ENTRY_INCLUDE = {
  user: { select: USER_REF_SELECT },
  project: { select: { id: true, name: true } },
  task: { select: { id: true, title: true } },
} as const satisfies Prisma.TimeEntryInclude;

export type TimeEntryRow = Prisma.TimeEntryGetPayload<{ include: typeof TIME_ENTRY_INCLUDE }>;

export const TIME_ENTRY_SORTABLE = ['startedAt', 'endedAt', 'minutes', 'createdAt'] as const satisfies readonly (keyof Prisma.TimeEntryOrderByWithRelationInput)[];
export const TIME_ENTRY_SEARCH_FIELDS = ['description'] as const satisfies readonly (keyof Prisma.TimeEntryWhereInput)[];

export interface TimeEntryTotalsRaw {
  entryCount: number;
  rateGroups: RateGroup[];
  byUser: { userId: string; user: TimeEntryRow['user'] | null; minutes: number }[];
  byProject: { projectId: string | null; projectName: string | null; minutes: number }[];
}

@Injectable()
export class TimeEntriesRepository extends BaseRepository<
  TimeEntryRow,
  Prisma.TimeEntryWhereInput,
  Prisma.TimeEntryUncheckedCreateInput,
  Prisma.TimeEntryUncheckedUpdateInput,
  Prisma.TimeEntryOrderByWithRelationInput
> {
  protected readonly entityName = 'Time entry';
  protected override readonly include = TIME_ENTRY_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.timeEntry;
  }

  /** The caller's currently running timer, if any. */
  findRunning(orgId: string, userId: string, db?: Db): Promise<TimeEntryRow | null> {
    return this.findFirst(orgId, { userId, endedAt: null }, db);
  }

  /** Aggregates for the (already built) filter, always org-scoped and soft-delete aware. */
  async totals(orgId: string, where: Prisma.TimeEntryWhereInput | undefined, db: Db = this.prisma): Promise<TimeEntryTotalsRaw> {
    const scoped = this.scope(orgId, where);
    const [count, rateGroups, byUserRows, byProjectRows] = await Promise.all([
      db.timeEntry.count({ where: scoped }),
      db.timeEntry.groupBy({ by: ['billable', 'hourlyRate'], where: scoped, _sum: { minutes: true } }),
      db.timeEntry.groupBy({ by: ['userId'], where: scoped, _sum: { minutes: true } }),
      db.timeEntry.groupBy({ by: ['projectId'], where: scoped, _sum: { minutes: true } }),
    ]);
    const users = await db.user.findMany({
      where: { organizationId: orgId, id: { in: byUserRows.map((r) => r.userId) } },
      select: USER_REF_SELECT,
    });
    const projectIds = byProjectRows.flatMap((r) => (r.projectId ? [r.projectId] : []));
    const projects = await db.project.findMany({
      where: { organizationId: orgId, id: { in: projectIds } },
      select: { id: true, name: true },
    });
    const userById = new Map(users.map((u) => [u.id, u]));
    const projectById = new Map(projects.map((p) => [p.id, p.name]));
    return {
      entryCount: count,
      rateGroups: rateGroups.map((g) => ({ billable: g.billable, hourlyRate: g.hourlyRate, minutes: g._sum.minutes ?? 0 })),
      byUser: byUserRows
        .map((r) => ({ userId: r.userId, user: userById.get(r.userId) ?? null, minutes: r._sum.minutes ?? 0 }))
        .sort((a, b) => b.minutes - a.minutes),
      byProject: byProjectRows
        .map((r) => ({ projectId: r.projectId, projectName: r.projectId ? (projectById.get(r.projectId) ?? null) : null, minutes: r._sum.minutes ?? 0 }))
        .sort((a, b) => b.minutes - a.minutes),
    };
  }
}
