import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const SEO_REPORT_INCLUDE = {
  client: { select: { id: true, name: true } },
  createdBy: { select: USER_REF_SELECT },
} as const satisfies Prisma.SeoReportInclude;

export type SeoReportRow = Prisma.SeoReportGetPayload<{ include: typeof SEO_REPORT_INCLUDE }>;

export const SEO_REPORT_SORTABLE = ['createdAt', 'updatedAt', 'period', 'publishedAt'] as const satisfies readonly (keyof Prisma.SeoReportOrderByWithRelationInput)[];
export const SEO_REPORT_SEARCH_FIELDS = ['period'] as const satisfies readonly (keyof Prisma.SeoReportWhereInput)[];

@Injectable()
export class SeoReportsRepository extends BaseRepository<
  SeoReportRow,
  Prisma.SeoReportWhereInput,
  Prisma.SeoReportUncheckedCreateInput,
  Prisma.SeoReportUncheckedUpdateInput,
  Prisma.SeoReportOrderByWithRelationInput
> {
  protected readonly entityName = 'SEO report';
  protected override readonly include = SEO_REPORT_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.seoReport;
  }
}
