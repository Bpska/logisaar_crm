import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const RECURRING_INCLUDE = {
  client: { select: { id: true, name: true } },
  items: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
} as const satisfies Prisma.RecurringInvoiceInclude;

export type RecurringInvoiceRow = Prisma.RecurringInvoiceGetPayload<{ include: typeof RECURRING_INCLUDE }>;

export const RECURRING_SORTABLE = ['createdAt', 'nextRunAt', 'lastRunAt', 'title', 'status', 'total'] as const satisfies readonly (keyof Prisma.RecurringInvoiceOrderByWithRelationInput)[];
export const RECURRING_SEARCH_FIELDS = ['title'] as const satisfies readonly (keyof Prisma.RecurringInvoiceWhereInput)[];

@Injectable()
export class RecurringInvoicesRepository extends BaseRepository<
  RecurringInvoiceRow,
  Prisma.RecurringInvoiceWhereInput,
  Prisma.RecurringInvoiceUncheckedCreateInput,
  Prisma.RecurringInvoiceUncheckedUpdateInput,
  Prisma.RecurringInvoiceOrderByWithRelationInput
> {
  protected readonly entityName = 'Recurring invoice';
  protected override readonly include = RECURRING_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.recurringInvoice;
  }

  /** Global scheduler scan (all orgs): active schedules whose nextRunAt has passed. */
  findDue(now: Date, limit = 200, db: Db = this.prisma) {
    return db.recurringInvoice.findMany({
      where: { deletedAt: null, status: 'active', nextRunAt: { lte: now } },
      select: { id: true, organizationId: true },
      orderBy: { nextRunAt: 'asc' },
      take: limit,
    });
  }

  /** Row lock so two workers can't generate the same period twice. */
  async lock(orgId: string, id: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM recurring_invoices WHERE id = ${id}::uuid AND organization_id = ${orgId}::uuid FOR UPDATE`;
  }

  async replaceItems(orgId: string, recurringInvoiceId: string, items: Omit<Prisma.RecurringInvoiceItemUncheckedCreateInput, 'organizationId' | 'recurringInvoiceId'>[], db: Db): Promise<void> {
    await db.recurringInvoiceItem.updateMany({ where: { organizationId: orgId, recurringInvoiceId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (items.length > 0) {
      await db.recurringInvoiceItem.createMany({ data: items.map((it) => ({ ...it, organizationId: orgId, recurringInvoiceId })) });
    }
  }
}
