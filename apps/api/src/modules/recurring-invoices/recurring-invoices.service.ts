import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import type { BillingFrequency } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import type { InvoiceResponseDto } from '../invoices/dto/invoice-response.dto';
import { toInvoiceDto } from '../invoices/invoices.mapper';
import type { InvoiceRow } from '../invoices/invoices.repository';
import { InvoicesService, systemActor } from '../invoices/invoices.service';
import { buildInvoiceParts } from '../invoices/lib/build-invoice';
import type { BuildItemInput } from '../invoices/lib/build-invoice';
import { stateCodeFrom } from '../invoices/lib/gst';
import { nextRunDate } from '../invoices/lib/recurrence';
import { OrganizationRepository } from '../settings/settings.repository';
import type { CreateRecurringInvoiceDto, ListRecurringInvoicesQueryDto, RecurringInvoiceResponseDto, UpdateRecurringInvoiceDto } from './dto/recurring-invoice.dto';
import { toRecurringInvoiceDto } from './recurring-invoices.mapper';
import type { RecurringInvoiceRow } from './recurring-invoices.repository';
import { RECURRING_SEARCH_FIELDS, RECURRING_SORTABLE, RecurringInvoicesRepository } from './recurring-invoices.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Max missed periods generated per schedule per run (protects against a long outage flooding invoices). */
export const MAX_CATCH_UP = 12;

export function buildRecurringFilters(query: ListRecurringInvoicesQueryDto): Prisma.RecurringInvoiceWhereInput {
  const and: Prisma.RecurringInvoiceWhereInput[] = [];
  const search = buildSearchWhere(query.q, RECURRING_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status?.length) and.push({ status: { in: query.status } });
  if (query.clientId) and.push({ clientId: query.clientId });
  return and.length ? { AND: and } : {};
}

/** First occurrence of the schedule at or after `now`, stepping from `from`. */
export function advancePast(from: Date, now: Date, frequency: BillingFrequency, intervalCount: number): Date {
  let next = from;
  for (let i = 0; i < 2000 && next.getTime() < now.getTime(); i++) next = nextRunDate(next, frequency, intervalCount);
  return next;
}

@Injectable()
export class RecurringInvoicesService {
  private readonly logger = new Logger(RecurringInvoicesService.name);

  constructor(
    private readonly recurring: RecurringInvoicesRepository,
    private readonly clients: ClientsRepository,
    private readonly orgs: OrganizationRepository,
    private readonly invoices: InvoicesService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListRecurringInvoicesQueryDto): Promise<PaginatedResponse<RecurringInvoiceResponseDto>> {
    const { rows, total } = await this.recurring.findPage(user.organizationId, {
      where: buildRecurringFilters(query),
      ...buildListArgs(query, { sortable: RECURRING_SORTABLE, defaultSort: 'nextRunAt' }),
    });
    return paginate(rows.map(toRecurringInvoiceDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<RecurringInvoiceResponseDto> {
    return toRecurringInvoiceDto(await this.recurring.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateRecurringInvoiceDto): Promise<RecurringInvoiceResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const built = await this.build(orgId, dto.clientId, dto.items, dto.placeOfSupply, db);
      this.assertWindow(dto.startDate, dto.endDate);
      const created = await this.recurring.create(
        orgId,
        {
          clientId: dto.clientId,
          title: dto.title,
          frequency: dto.frequency,
          intervalCount: dto.intervalCount ?? 1,
          startDate: dto.startDate,
          endDate: dto.endDate ?? null,
          nextRunAt: dto.startDate,
          dueInDays: dto.dueInDays ?? 15,
          status: 'active',
          placeOfSupply: built.parts.placeOfSupply,
          isInterState: built.parts.isInterState,
          autoSend: dto.autoSend ?? false,
          subtotal: built.parts.totals.subtotal,
          taxTotal: built.parts.totals.taxTotal,
          total: built.parts.totals.total,
          notes: dto.notes ?? null,
        },
        db,
      );
      await this.recurring.replaceItems(orgId, created.id, built.items, db);
      const row = await this.recurring.findOneOrFail(orgId, created.id, db);
      await this.audit.record({ actor: user, action: 'recurring_invoice.create', entityType: null, entityId: row.id, after: row }, db);
      return toRecurringInvoiceDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateRecurringInvoiceDto): Promise<RecurringInvoiceResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.recurring.lock(orgId, id, db);
      const before = await this.recurring.findOneOrFail(orgId, id, db);
      if (before.status === 'ended' && dto.status === 'active') {
        throw new ConflictException({ message: 'An ended schedule cannot be resumed; extend endDate or create a new one' });
      }
      const clientId = dto.clientId ?? before.clientId;
      const items: BuildItemInput[] =
        dto.items ??
        before.items.map((i) => ({
          description: i.description,
          hsnSac: i.hsnSac,
          quantity: i.quantity.toString(),
          unitPrice: i.unitPrice.toString(),
          taxRate: i.taxRate.toString(),
          serviceId: i.serviceId,
        }));
      const built = await this.build(orgId, clientId, items, dto.placeOfSupply ?? (dto.clientId ? undefined : stateCodeFrom(before.placeOfSupply)), db);
      const startDate = dto.startDate ?? before.startDate;
      const endDate = dto.endDate !== undefined ? dto.endDate : before.endDate;
      this.assertWindow(startDate, endDate ?? undefined);

      const frequency = (dto.frequency ?? before.frequency) as BillingFrequency;
      const intervalCount = dto.intervalCount ?? before.intervalCount;
      const now = new Date();
      let nextRunAt = before.nextRunAt;
      let status = (dto.status ?? before.status) as typeof before.status;
      if (dto.startDate && !before.lastRunAt) nextRunAt = dto.startDate;
      // Resuming: skip periods missed while paused instead of back-filling them.
      if (before.status === 'paused' && dto.status === 'active') nextRunAt = advancePast(nextRunAt, now, frequency, intervalCount);
      if (endDate && nextRunAt.getTime() > endDate.getTime()) status = 'ended';

      await this.recurring.update(
        orgId,
        id,
        {
          clientId,
          title: dto.title,
          frequency,
          intervalCount,
          startDate,
          endDate,
          nextRunAt,
          dueInDays: dto.dueInDays,
          status,
          autoSend: dto.autoSend,
          notes: dto.notes,
          placeOfSupply: built.parts.placeOfSupply,
          isInterState: built.parts.isInterState,
          subtotal: built.parts.totals.subtotal,
          taxTotal: built.parts.totals.taxTotal,
          total: built.parts.totals.total,
        },
        db,
      );
      await this.recurring.replaceItems(orgId, id, built.items, db);
      const after = await this.recurring.findOneOrFail(orgId, id, db);
      await this.audit.record({ actor: user, action: 'recurring_invoice.update', entityType: null, entityId: id, before, after }, db);
      return toRecurringInvoiceDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const before = await this.recurring.findOneOrFail(orgId, id, db);
      await this.recurring.softDelete(orgId, id, db);
      await db.recurringInvoiceItem.updateMany({ where: { organizationId: orgId, recurringInvoiceId: id, deletedAt: null }, data: { deletedAt: new Date() } });
      await this.audit.record({ actor: user, action: 'recurring_invoice.delete', entityType: null, entityId: id, before }, db);
    });
  }

  /** POST /recurring-invoices/:id/run: generate the next scheduled invoice immediately and advance the schedule. */
  async runNow(user: RequestUser, id: string): Promise<InvoiceResponseDto> {
    const result = await this.generate(user.organizationId, id, new Date(), { force: true, actor: user });
    if (!result) throw new ConflictException({ message: 'This schedule is not active' });
    await this.maybeAutoSend(result.autoSend, user, result.invoice);
    return toInvoiceDto(result.invoice);
  }

  // -------------------------------------------------------------------------
  // Processor
  // -------------------------------------------------------------------------

  /** Scheduler entry point: generates every due invoice across all orgs. Returns how many were created. */
  async processDue(now: Date = new Date()): Promise<number> {
    const due = await this.recurring.findDue(now);
    let created = 0;
    for (const { id, organizationId } of due) {
      for (let i = 0; i < MAX_CATCH_UP; i++) {
        try {
          const result = await this.generate(organizationId, id, now);
          if (!result) break;
          created++;
          await this.maybeAutoSend(result.autoSend, systemActor(organizationId), result.invoice);
        } catch (e) {
          this.logger.error(`Recurring invoice ${id} failed: ${(e as Error).message}`);
          break;
        }
      }
    }
    if (created > 0) this.logger.log(`Generated ${created} recurring invoice(s)`);
    return created;
  }

  /**
   * One period for one schedule, in one transaction (row-locked so concurrent workers can't double-bill).
   * Returns null when nothing is due / the schedule is not active.
   */
  async generate(
    orgId: string,
    id: string,
    now: Date,
    opts: { force?: boolean; actor?: RequestUser } = {},
  ): Promise<{ invoice: InvoiceRow; autoSend: boolean } | null> {
    return this.tx.run(async (db) => {
      await this.recurring.lock(orgId, id, db);
      const r = await this.recurring.findOne(orgId, id, db);
      if (!r || r.status !== 'active') return null;
      if (!opts.force && r.nextRunAt.getTime() > now.getTime()) return null;
      const actor = opts.actor ?? systemActor(orgId);
      if (r.endDate && r.nextRunAt.getTime() > r.endDate.getTime()) {
        await this.recurring.update(orgId, id, { status: 'ended' }, db);
        return null;
      }
      const issueDate = r.nextRunAt;
      const invoice = await this.invoices.insert(
        orgId,
        opts.actor?.id ?? null,
        {
          clientId: r.clientId,
          issueDate,
          dueDate: new Date(issueDate.getTime() + r.dueInDays * DAY_MS),
          placeOfSupply: stateCodeFrom(r.placeOfSupply),
          notes: r.notes,
          items: r.items.map((i) => ({
            description: i.description,
            hsnSac: i.hsnSac,
            quantity: i.quantity.toString(),
            unitPrice: i.unitPrice.toString(),
            taxRate: i.taxRate.toString(),
            serviceId: i.serviceId,
          })),
        },
        db,
        { recurringInvoiceId: r.id },
      );
      const next = nextRunDate(r.nextRunAt, r.frequency, r.intervalCount);
      const ended = r.endDate ? next.getTime() > r.endDate.getTime() : false;
      const after = await this.recurring.update(orgId, id, { lastRunAt: now, nextRunAt: next, ...(ended ? { status: 'ended' as const } : {}) }, db);
      await this.audit.record({ actor, action: 'recurring_invoice.run', entityType: null, entityId: id, before: r, after }, db);
      await this.audit.record({ actor, action: 'create', entityType: 'invoice', entityId: invoice.id, after: invoice }, db);
      return { invoice, autoSend: r.autoSend };
    });
  }

  private async maybeAutoSend(autoSend: boolean, actor: RequestUser, invoice: InvoiceRow): Promise<void> {
    if (!autoSend) return;
    try {
      await this.invoices.send(actor, invoice.id);
    } catch (e) {
      this.logger.warn(`Auto-send of ${invoice.invoiceNumber} failed: ${(e as Error).message}`);
    }
  }

  private assertWindow(start: Date, end?: Date | null): void {
    if (end && end.getTime() < start.getTime()) {
      throw new BadRequestException({ message: 'endDate cannot be before startDate', details: { field: 'endDate' } });
    }
  }

  /** Validates the client and runs the GST engine on the template lines (for the stored subtotal/tax/total). */
  private async build(orgId: string, clientId: string, items: BuildItemInput[], placeOfSupply: string | null | undefined, db: Db) {
    const [org, client] = await Promise.all([this.orgs.findOrFail(orgId, db), this.clients.findOne(orgId, clientId, db)]);
    if (!client) throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
    // Recurring lines carry no per-line discount.
    const clean = items.map((i) => ({ ...i, discount: '0' }));
    const parts = buildInvoiceParts(org, client, clean, placeOfSupply);
    const rows = parts.items.map((i) => ({
      serviceId: i.serviceId ?? null,
      description: i.description,
      hsnSac: i.hsnSac ?? null,
      quantity: i.quantity as Prisma.Decimal,
      unitPrice: i.unitPrice as Prisma.Decimal,
      taxRate: i.taxRate as Prisma.Decimal,
      position: i.position ?? 0,
    }));
    return { parts, items: rows };
  }
}

export type { RecurringInvoiceRow };
