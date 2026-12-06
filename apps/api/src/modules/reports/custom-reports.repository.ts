import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';
import type { CustomReportQuery } from './custom-report-builder';
import type { CustomReportEntity } from './dto/custom-report.dto';

export type CustomReportRow = Prisma.CustomReportGetPayload<object>;
export const CUSTOM_REPORT_SORTABLE = ['name', 'entity', 'createdAt'] as const satisfies readonly (keyof Prisma.CustomReportOrderByWithRelationInput)[];

/** Saved custom report definitions (org-scoped, soft-deleted). */
@Injectable()
export class CustomReportsRepository extends BaseRepository<
  CustomReportRow,
  Prisma.CustomReportWhereInput,
  Prisma.CustomReportUncheckedCreateInput,
  Prisma.CustomReportUncheckedUpdateInput,
  Prisma.CustomReportOrderByWithRelationInput
> {
  protected readonly entityName = 'Custom report';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.customReport;
  }
}

/** Structural view of the delegate methods the runner uses (lead/client/project/invoice/task). */
interface ReportDelegate {
  findMany(args: object): Promise<Record<string, unknown>[]>;
  groupBy(args: object): Promise<Record<string, unknown>[]>;
}

/**
 * Executes a validated CustomReportQuery through Prisma's query builder. The entity → delegate
 * mapping is a closed switch; tenant scope (organizationId + deletedAt) and the caller's
 * record-level scope are ANDed on last so user filters can never widen them.
 */
@Injectable()
export class CustomReportQueryRunner {
  constructor(private readonly prisma: PrismaService) {}

  private delegate(entity: CustomReportEntity, db: Db): ReportDelegate {
    switch (entity) {
      case 'leads':
        return db.lead as unknown as ReportDelegate;
      case 'clients':
        return db.client as unknown as ReportDelegate;
      case 'projects':
        return db.project as unknown as ReportDelegate;
      case 'invoices':
        return db.invoice as unknown as ReportDelegate;
      case 'tasks':
        return db.task as unknown as ReportDelegate;
    }
  }

  private where(orgId: string, q: CustomReportQuery, recordScope: object | undefined): object {
    const and: object[] = [q.where, { organizationId: orgId, deletedAt: null }];
    if (recordScope) and.push(recordScope);
    return { AND: and };
  }

  /** Plain rows, newest first. Fetches `limit + 1` so the caller can flag truncation. */
  findRows(orgId: string, q: CustomReportQuery, limit: number, recordScope?: object, db?: Db): Promise<Record<string, unknown>[]> {
    return this.delegate(q.entity, db ?? this.prisma).findMany({
      where: this.where(orgId, q, recordScope),
      select: q.select,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: limit + 1,
    });
  }

  /** `GROUP BY q.groupBy` with `_count` and `_sum` of the numeric selected fields. */
  groupRows(orgId: string, q: CustomReportQuery, recordScope?: object, db?: Db): Promise<Record<string, unknown>[]> {
    const groupBy = q.groupBy as string;
    return this.delegate(q.entity, db ?? this.prisma).groupBy({
      by: [groupBy],
      where: this.where(orgId, q, recordScope),
      _count: { _all: true },
      ...(q.sumFields.length ? { _sum: Object.fromEntries(q.sumFields.map((f) => [f, true])) } : {}),
    });
  }
}
