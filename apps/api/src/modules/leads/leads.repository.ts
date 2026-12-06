import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------

/** Relations loaded on every lead read/write — defines the LeadRow shape the mapper consumes. */
export const LEAD_INCLUDE = {
  owner: { select: USER_REF_SELECT },
} as const satisfies Prisma.LeadInclude;

export type LeadRow = Prisma.LeadGetPayload<{ include: typeof LEAD_INCLUDE }>;

/** `?sort=` allow-list. `satisfies` makes a typo a compile error. */
export const LEAD_SORTABLE = [
  'createdAt',
  'updatedAt',
  'name',
  'companyName',
  'status',
  'source',
  'score',
  'estimatedValue',
  'nextFollowUpAt',
  'lastContactedAt',
] as const satisfies readonly (keyof Prisma.LeadOrderByWithRelationInput)[];

/** `?q=` fields (ILIKE, backed by pg_trgm GIN indexes). */
export const LEAD_SEARCH_FIELDS = ['name', 'email', 'companyName', 'phone'] as const satisfies readonly (keyof Prisma.LeadWhereInput)[];

@Injectable()
export class LeadsRepository extends BaseRepository<
  LeadRow,
  Prisma.LeadWhereInput,
  Prisma.LeadUncheckedCreateInput,
  Prisma.LeadUncheckedUpdateInput,
  Prisma.LeadOrderByWithRelationInput
> {
  protected readonly entityName = 'Lead';
  protected override readonly include = LEAD_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.lead;
  }
}

// ---------------------------------------------------------------------------
// Lead activities (child resource; always accessed through a lead)
// ---------------------------------------------------------------------------

export const LEAD_ACTIVITY_INCLUDE = {
  user: { select: USER_REF_SELECT },
} as const satisfies Prisma.LeadActivityInclude;

export type LeadActivityRow = Prisma.LeadActivityGetPayload<{ include: typeof LEAD_ACTIVITY_INCLUDE }>;

export const LEAD_ACTIVITY_SORTABLE = ['occurredAt', 'createdAt', 'type'] as const satisfies readonly (keyof Prisma.LeadActivityOrderByWithRelationInput)[];

@Injectable()
export class LeadActivitiesRepository extends BaseRepository<
  LeadActivityRow,
  Prisma.LeadActivityWhereInput,
  Prisma.LeadActivityUncheckedCreateInput,
  Prisma.LeadActivityUncheckedUpdateInput,
  Prisma.LeadActivityOrderByWithRelationInput
> {
  protected readonly entityName = 'Lead activity';
  protected override readonly include = LEAD_ACTIVITY_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.leadActivity;
  }

  /** Activity counts by type for one lead (scoring input). */
  async countByType(orgId: string, leadId: string, db?: Db): Promise<Partial<Record<Prisma.LeadActivityGroupByOutputType['type'], number>>> {
    const rows = await (db ?? this.prisma).leadActivity.groupBy({
      by: ['type'],
      where: { organizationId: orgId, leadId, deletedAt: null },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((r) => [r.type, r._count._all]));
  }
}
