import { Injectable } from '@nestjs/common';
import type { Prisma, Service } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const SERVICE_SORTABLE = ['createdAt', 'updatedAt', 'name', 'type', 'defaultPrice', 'isActive'] as const satisfies readonly (keyof Prisma.ServiceOrderByWithRelationInput)[];
export const SERVICE_SEARCH_FIELDS = ['name', 'description', 'sacCode'] as const satisfies readonly (keyof Prisma.ServiceWhereInput)[];

/** The sellable service catalogue (AI Agent, Website, App, ...). */
@Injectable()
export class ServicesRepository extends BaseRepository<
  Service,
  Prisma.ServiceWhereInput,
  Prisma.ServiceUncheckedCreateInput,
  Prisma.ServiceUncheckedUpdateInput,
  Prisma.ServiceOrderByWithRelationInput
> {
  protected readonly entityName = 'Service';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.service;
  }
}

// ---------------------------------------------------------------------------
// Client services (what a client buys: retainer or one-time)
// ---------------------------------------------------------------------------

export const CLIENT_SERVICE_INCLUDE = {
  service: { select: { id: true, name: true, type: true } },
  client: { select: { id: true, name: true } },
} as const satisfies Prisma.ClientServiceInclude;

export type ClientServiceRow = Prisma.ClientServiceGetPayload<{ include: typeof CLIENT_SERVICE_INCLUDE }>;

export const CLIENT_SERVICE_SORTABLE = ['createdAt', 'updatedAt', 'startDate', 'endDate', 'amount', 'status'] as const satisfies readonly (keyof Prisma.ClientServiceOrderByWithRelationInput)[];
export const CLIENT_SERVICE_SEARCH_FIELDS = ['scope'] as const satisfies readonly (keyof Prisma.ClientServiceWhereInput)[];

@Injectable()
export class ClientServicesRepository extends BaseRepository<
  ClientServiceRow,
  Prisma.ClientServiceWhereInput,
  Prisma.ClientServiceUncheckedCreateInput,
  Prisma.ClientServiceUncheckedUpdateInput,
  Prisma.ClientServiceOrderByWithRelationInput
> {
  protected readonly entityName = 'Client service';
  protected override readonly include = CLIENT_SERVICE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.clientService;
  }
}

// ---------------------------------------------------------------------------
// Retainer periods
// ---------------------------------------------------------------------------

export type RetainerPeriodRow = Prisma.RetainerPeriodGetPayload<object>;
export const RETAINER_PERIOD_SORTABLE = ['periodStart', 'periodEnd', 'createdAt'] as const satisfies readonly (keyof Prisma.RetainerPeriodOrderByWithRelationInput)[];

@Injectable()
export class RetainerPeriodsRepository extends BaseRepository<
  RetainerPeriodRow,
  Prisma.RetainerPeriodWhereInput,
  Prisma.RetainerPeriodUncheckedCreateInput,
  Prisma.RetainerPeriodUncheckedUpdateInput,
  Prisma.RetainerPeriodOrderByWithRelationInput
> {
  protected readonly entityName = 'Retainer period';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.retainerPeriod;
  }

  /** Minutes logged by the client's projects within [periodStart, periodEnd). */
  async minutesLogged(orgId: string, clientId: string, periodStart: Date, periodEnd: Date, db: Db = this.prisma): Promise<number> {
    const agg = await db.timeEntry.aggregate({
      where: {
        organizationId: orgId,
        deletedAt: null,
        startedAt: { gte: periodStart, lt: periodEnd },
        project: { clientId, deletedAt: null },
      },
      _sum: { minutes: true },
    });
    return agg._sum.minutes ?? 0;
  }
}

