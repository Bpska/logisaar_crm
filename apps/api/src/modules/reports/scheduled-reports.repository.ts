import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type ScheduledReportRow = Prisma.ScheduledReportGetPayload<object>;
export const SCHEDULED_REPORT_SORTABLE = ['name', 'nextRunAt', 'lastRunAt', 'createdAt'] as const satisfies readonly (keyof Prisma.ScheduledReportOrderByWithRelationInput)[];
export const SCHEDULED_REPORT_SEARCH_FIELDS = ['name'] as const satisfies readonly (keyof Prisma.ScheduledReportWhereInput)[];

@Injectable()
export class ScheduledReportsRepository extends BaseRepository<
  ScheduledReportRow,
  Prisma.ScheduledReportWhereInput,
  Prisma.ScheduledReportUncheckedCreateInput,
  Prisma.ScheduledReportUncheckedUpdateInput,
  Prisma.ScheduledReportOrderByWithRelationInput
> {
  protected readonly entityName = 'Scheduled report';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.scheduledReport;
  }

  /** Every live schedule whose `nextRunAt` is due, across all organizations (scheduler scan). */
  findDue(now: Date, limit = 50, db?: Db): Promise<ScheduledReportRow[]> {
    return (db ?? this.prisma).scheduledReport.findMany({
      where: { deletedAt: null, nextRunAt: { lte: now } },
      orderBy: { nextRunAt: 'asc' },
      take: limit,
    });
  }

  /**
   * Optimistic claim: moves `nextRunAt` forward only if it still equals the value we read, so two
   * API instances polling at once never both send the same run. Returns false when someone else won.
   */
  async claim(orgId: string, id: string, expectedNextRunAt: Date, nextRunAt: Date, lastRunAt: Date, db?: Db): Promise<boolean> {
    const res = await (db ?? this.prisma).scheduledReport.updateMany({
      where: { id, organizationId: orgId, deletedAt: null, nextRunAt: expectedNextRunAt },
      data: { nextRunAt, lastRunAt },
    });
    return res.count === 1;
  }
}
