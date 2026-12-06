import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Invoices
// ---------------------------------------------------------------------------

export const INVOICE_INCLUDE = {
  client: { select: { id: true, name: true, gstin: true } },
  items: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
  payments: { where: { deletedAt: null }, orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }], include: { recordedBy: { select: USER_REF_SELECT } } },
} as const satisfies Prisma.InvoiceInclude;

export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

export const INVOICE_SORTABLE = [
  'createdAt',
  'issueDate',
  'dueDate',
  'invoiceNumber',
  'status',
  'total',
  'balanceDue',
] as const satisfies readonly (keyof Prisma.InvoiceOrderByWithRelationInput)[];

export const INVOICE_SEARCH_FIELDS = ['invoiceNumber', 'billingName', 'billingGstin'] as const satisfies readonly (keyof Prisma.InvoiceWhereInput)[];

@Injectable()
export class InvoicesRepository extends BaseRepository<
  InvoiceRow,
  Prisma.InvoiceWhereInput,
  Prisma.InvoiceUncheckedCreateInput,
  Prisma.InvoiceUncheckedUpdateInput,
  Prisma.InvoiceOrderByWithRelationInput
> {
  protected readonly entityName = 'Invoice';
  protected override readonly include = INVOICE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.invoice;
  }

  /**
   * Next sequence number for `stem` (e.g. `LT/2026-27/`), safe under concurrency: a transaction-level
   * advisory lock serialises numbering per org+stem, and soft-deleted invoices still count because
   * the (organization_id, invoice_number) unique index covers them too. MUST run inside a transaction.
   */
  async nextSequence(orgId: string, stem: string, db: Db): Promise<number> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`invoice-number:${orgId}:${stem}`}))`;
    const rows = await db.$queryRaw<{ max: number | null }[]>(Prisma.sql`
      SELECT MAX(CAST(substr(invoice_number, ${stem.length + 1}) AS integer)) AS max
      FROM invoices
      WHERE organization_id = ${orgId}::uuid
        AND invoice_number LIKE ${`${escapeLike(stem)}%`}
        AND substr(invoice_number, ${stem.length + 1}) ~ '^[0-9]+$'`);
    return (rows[0]?.max ?? 0) + 1;
  }

  /** Row lock for the duration of the transaction (payments / state changes must not interleave). */
  async lock(orgId: string, id: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM invoices WHERE id = ${id}::uuid AND organization_id = ${orgId}::uuid FOR UPDATE`;
  }

  /** Replaces the line items: old rows are soft-deleted, new ones inserted. */
  async replaceItems(orgId: string, invoiceId: string, items: Omit<Prisma.InvoiceItemUncheckedCreateInput, 'organizationId' | 'invoiceId'>[], db: Db): Promise<void> {
    await db.invoiceItem.updateMany({ where: { organizationId: orgId, invoiceId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (items.length > 0) {
      await db.invoiceItem.createMany({ data: items.map((it) => ({ ...it, organizationId: orgId, invoiceId })) });
    }
  }

  /** Invoices that are past due and still collectible (global scan for the overdue job). */
  findOverdueCandidates(now: Date, db: Db = this.prisma) {
    return db.invoice.findMany({
      where: { deletedAt: null, status: { in: ['sent', 'partially_paid'] }, dueDate: { lt: now }, balanceDue: { gt: 0 } },
      select: { id: true, organizationId: true, invoiceNumber: true, clientId: true, balanceDue: true, dueDate: true },
      take: 1000,
    });
  }

  async markOverdue(ids: string[], db: Db = this.prisma): Promise<number> {
    const res = await db.invoice.updateMany({
      where: { id: { in: ids }, deletedAt: null, status: { in: ['sent', 'partially_paid'] } },
      data: { status: 'overdue' },
    });
    return res.count;
  }
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export const PAYMENT_INCLUDE = {
  recordedBy: { select: USER_REF_SELECT },
} as const satisfies Prisma.PaymentInclude;

export type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

export const PAYMENT_SORTABLE = ['paidAt', 'createdAt', 'amount', 'method'] as const satisfies readonly (keyof Prisma.PaymentOrderByWithRelationInput)[];

@Injectable()
export class PaymentsRepository extends BaseRepository<
  PaymentRow,
  Prisma.PaymentWhereInput,
  Prisma.PaymentUncheckedCreateInput,
  Prisma.PaymentUncheckedUpdateInput,
  Prisma.PaymentOrderByWithRelationInput
> {
  protected readonly entityName = 'Payment';
  protected override readonly include = PAYMENT_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.payment;
  }
}
