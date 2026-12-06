import { BadRequestException, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { EmailService } from '../email/email.service';
import { ProjectsRepository } from '../projects/projects.repository';
import { ServicesRepository } from '../services/services.repository';
import { OrganizationRepository } from '../settings/settings.repository';
import type { CreateInvoiceDto, CreatePaymentDto, CreatePaymentLinkDto, SendInvoiceDto, UpdateInvoiceDto } from './dto/invoice-input.dto';
import type { InvoiceResponseDto, PaymentLinkResponseDto, PaymentResponseDto } from './dto/invoice-response.dto';
import type { ListInvoicesQueryDto, ListPaymentsQueryDto } from './dto/list-invoices-query.dto';
import { toInvoiceDto, toPaymentDto } from './invoices.mapper';
import type { InvoiceRow } from './invoices.repository';
import { INVOICE_SEARCH_FIELDS, INVOICE_SORTABLE, InvoicesRepository, PAYMENT_SORTABLE, PaymentsRepository } from './invoices.repository';
import { buildInvoiceParts } from './lib/build-invoice';
import type { BuildItemInput } from './lib/build-invoice';
import { formatInvoiceNumber, invoiceNumberStem } from './lib/invoice-number';
import { applyPayment, assertTransition, COLLECTIBLE_STATUSES } from './lib/invoice-status';
import { RazorpayService } from './razorpay.service';
import { TaxesRepository } from './taxes.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_PAYMENT_TERMS_DAYS = 15;

/** Past due, still collectible, balance outstanding. */
const OVERDUE_STATUSES = ['sent', 'partially_paid', 'overdue'] as const;

export function buildInvoiceFilters(query: ListInvoicesQueryDto, now: Date = new Date()): Prisma.InvoiceWhereInput {
  const and: Prisma.InvoiceWhereInput[] = [];
  const search = buildSearchWhere(query.q, INVOICE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status?.length) and.push({ status: { in: query.status } });
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.projectId) and.push({ projectId: query.projectId });
  if (query.overdue === true) {
    and.push({ status: { in: [...OVERDUE_STATUSES] } }, { dueDate: { lt: now } }, { balanceDue: { gt: 0 } });
  }
  const issue = range(query.issueFrom, query.issueTo);
  if (issue) and.push({ issueDate: issue });
  const due = range(query.dueFrom, query.dueTo);
  if (due) and.push({ dueDate: due });
  return and.length ? { AND: and } : {};
}

/** Actor for system-initiated writes (scheduler / recurring processor): audit rows get a NULL actor. */
export function systemActor(organizationId: string): RequestUser {
  return { id: null, organizationId } as unknown as RequestUser;
}

export interface InvoiceInput {
  clientId: string;
  projectId?: string | null;
  issueDate?: Date;
  dueDate?: Date;
  placeOfSupply?: string | null;
  currency?: string;
  notes?: string | null;
  terms?: string | null;
  items: BuildItemInput[];
}

@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);

  constructor(
    private readonly invoices: InvoicesRepository,
    private readonly payments: PaymentsRepository,
    private readonly taxes: TaxesRepository,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly projects: ProjectsRepository,
    private readonly services: ServicesRepository,
    private readonly orgs: OrganizationRepository,
    private readonly email: EmailService,
    private readonly razorpay: RazorpayService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // -------------------------------------------------------------------------
  // Reads
  // -------------------------------------------------------------------------

  async list(user: RequestUser, query: ListInvoicesQueryDto): Promise<PaginatedResponse<InvoiceResponseDto>> {
    const { rows, total } = await this.invoices.findPage(user.organizationId, {
      where: buildInvoiceFilters(query),
      ...buildListArgs(query, { sortable: INVOICE_SORTABLE, defaultSort: '-issueDate' }),
    });
    return paginate(rows.map(toInvoiceDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<InvoiceResponseDto> {
    return toInvoiceDto(await this.invoices.findOneOrFail(user.organizationId, id));
  }

  async listPayments(user: RequestUser, invoiceId: string, query: ListPaymentsQueryDto): Promise<PaginatedResponse<PaymentResponseDto>> {
    await this.invoices.findOneOrFail(user.organizationId, invoiceId);
    const { rows, total } = await this.payments.findPage(user.organizationId, {
      where: { invoiceId },
      ...buildListArgs(query, { sortable: PAYMENT_SORTABLE, defaultSort: '-paidAt' }),
    });
    return paginate(rows.map(toPaymentDto), total, query);
  }

  // -------------------------------------------------------------------------
  // Writes
  // -------------------------------------------------------------------------

  create(user: RequestUser, dto: CreateInvoiceDto): Promise<InvoiceResponseDto> {
    return this.tx.run(async (db) => {
      const row = await this.insert(user.organizationId, user.id, dto, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'invoice', entityId: row.id, after: row }, db);
      return toInvoiceDto(row);
    });
  }

  /**
   * Shared by POST /invoices and the recurring processor: validates references, runs the GST engine,
   * allocates the next FY number and writes invoice + items. Call inside a transaction.
   */
  async insert(
    orgId: string,
    createdById: string | null,
    input: InvoiceInput,
    db: Db,
    extra: { recurringInvoiceId?: string } = {},
  ): Promise<InvoiceRow> {
    const org = await this.orgs.findOrFail(orgId, db);
    const client = await this.clients.findOne(orgId, input.clientId, db);
    if (!client) throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
    await this.assertRefs(orgId, input, db);
    const parts = buildInvoiceParts(org, client, input.items, input.placeOfSupply);
    const issueDate = input.issueDate ?? new Date();
    const dueDate = input.dueDate ?? new Date(issueDate.getTime() + DEFAULT_PAYMENT_TERMS_DAYS * DAY_MS);
    this.assertDates(issueDate, dueDate);

    const stem = invoiceNumberStem(org.invoicePrefix, issueDate);
    const seq = await this.invoices.nextSequence(orgId, stem, db);
    const created = await this.invoices.create(
      orgId,
      {
        invoiceNumber: formatInvoiceNumber(org.invoicePrefix, issueDate, seq),
        clientId: client.id,
        projectId: input.projectId ?? null,
        recurringInvoiceId: extra.recurringInvoiceId ?? null,
        createdById,
        status: 'draft',
        currency: input.currency ?? org.currency,
        issueDate,
        dueDate,
        ...this.totalsColumns(parts),
        amountPaid: new Prisma.Decimal(0),
        balanceDue: parts.totals.total,
        placeOfSupply: parts.placeOfSupply,
        isInterState: parts.isInterState,
        supplierGstin: parts.supplierGstin,
        billingName: parts.billingName,
        billingGstin: parts.billingGstin,
        billingStateCode: parts.billingStateCode,
        billingAddress: parts.billingAddress,
        notes: input.notes ?? null,
        terms: input.terms ?? null,
        publicToken: null,
      },
      db,
    );
    await this.invoices.replaceItems(orgId, created.id, parts.items, db);
    return this.invoices.findOneOrFail(orgId, created.id, db);
  }

  update(user: RequestUser, id: string, dto: UpdateInvoiceDto): Promise<InvoiceResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.invoices.lock(orgId, id, db);
      const before = await this.invoices.findOneOrFail(orgId, id, db);
      let after: InvoiceRow;
      if (before.status !== 'draft') {
        const locked = ['clientId', 'projectId', 'issueDate', 'placeOfSupply', 'currency', 'items'] as const;
        const touched = locked.filter((k) => dto[k] !== undefined);
        if (touched.length > 0) {
          throw new ConflictException({
            message: 'Only draft invoices can change line items, client or dates; dueDate, notes and terms can still be edited',
            details: { fields: touched, status: before.status },
          });
        }
        after = await this.invoices.update(
          orgId,
          id,
          { ...(dto.dueDate ? { dueDate: dto.dueDate } : {}), ...(dto.notes !== undefined ? { notes: dto.notes } : {}), ...(dto.terms !== undefined ? { terms: dto.terms } : {}) },
          db,
        );
      } else {
        after = await this.updateDraft(orgId, before, dto, db);
      }
      await this.audit.record({ actor: user, action: 'update', entityType: 'invoice', entityId: id, before, after }, db);
      return toInvoiceDto(after);
    });
  }

  private async updateDraft(orgId: string, before: InvoiceRow, dto: UpdateInvoiceDto, db: Db): Promise<InvoiceRow> {
    const merged: InvoiceInput = {
      clientId: dto.clientId ?? before.clientId,
      projectId: dto.projectId !== undefined ? dto.projectId : before.projectId,
      issueDate: dto.issueDate ?? before.issueDate,
      dueDate: dto.dueDate ?? before.dueDate,
      placeOfSupply: dto.placeOfSupply ?? (dto.clientId ? undefined : before.billingStateCode),
      currency: dto.currency ?? before.currency,
      notes: dto.notes !== undefined ? dto.notes : before.notes,
      terms: dto.terms !== undefined ? dto.terms : before.terms,
      items:
        dto.items ??
        before.items.map((i) => ({
          description: i.description,
          hsnSac: i.hsnSac,
          quantity: i.quantity.toString(),
          unitPrice: i.unitPrice.toString(),
          discount: i.discount.toString(),
          taxRate: i.taxRate.toString(),
          serviceId: i.serviceId,
          taxId: i.taxId,
        })),
    };
    const org = await this.orgs.findOrFail(orgId, db);
    const client = await this.clients.findOne(orgId, merged.clientId, db);
    if (!client) throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
    await this.assertRefs(orgId, merged, db);
    const parts = buildInvoiceParts(org, client, merged.items, merged.placeOfSupply);
    this.assertDates(merged.issueDate as Date, merged.dueDate as Date);
    await this.invoices.update(
      orgId,
      before.id,
      {
        clientId: client.id,
        projectId: merged.projectId ?? null,
        currency: merged.currency,
        issueDate: merged.issueDate,
        dueDate: merged.dueDate,
        ...this.totalsColumns(parts),
        balanceDue: parts.totals.total.minus(before.amountPaid),
        placeOfSupply: parts.placeOfSupply,
        isInterState: parts.isInterState,
        supplierGstin: parts.supplierGstin,
        billingName: parts.billingName,
        billingGstin: parts.billingGstin,
        billingStateCode: parts.billingStateCode,
        billingAddress: parts.billingAddress,
        notes: merged.notes ?? null,
        terms: merged.terms ?? null,
      },
      db,
    );
    await this.invoices.replaceItems(orgId, before.id, parts.items, db);
    return this.invoices.findOneOrFail(orgId, before.id, db);
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.invoices.lock(orgId, id, db);
      const before = await this.invoices.findOneOrFail(orgId, id, db);
      if (before.status !== 'draft' && before.status !== 'void') {
        throw new ConflictException({ message: 'Only draft or void invoices can be deleted; void the invoice first', details: { status: before.status } });
      }
      await this.invoices.softDelete(orgId, id, db);
      await db.invoiceItem.updateMany({ where: { organizationId: orgId, invoiceId: id, deletedAt: null }, data: { deletedAt: new Date() } });
      await this.audit.record({ actor: user, action: 'delete', entityType: 'invoice', entityId: id, before }, db);
    });
  }

  /** draft -> sent (and emails the client). Re-sending an already sent invoice only re-emails it. */
  async send(user: RequestUser, id: string, dto: SendInvoiceDto = {}): Promise<InvoiceResponseDto> {
    const { row, messageId } = await this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.invoices.lock(orgId, id, db);
      const before = await this.invoices.findOneOrFail(orgId, id, db);
      if (before.status === 'paid' || before.status === 'void') {
        throw new ConflictException({ message: `A ${before.status} invoice cannot be sent`, details: { status: before.status } });
      }
      let after = before;
      if (before.status === 'draft') {
        assertTransition('draft', 'sent');
        if (before.items.length === 0) throw new BadRequestException({ message: 'Cannot send an invoice without line items' });
        const org = await this.orgs.findOrFail(orgId, db);
        after = await this.invoices.update(orgId, id, { status: 'sent', sentAt: new Date(), supplierGstin: org.gstin }, db);
        await this.audit.record({ actor: user, action: 'send', entityType: 'invoice', entityId: id, before, after }, db);
      }
      const messageId = await this.queueEmail(user, after, dto, db);
      return { row: after, messageId };
    });
    if (messageId) {
      try {
        await this.email.dispatch(user.organizationId, messageId);
      } catch (e) {
        this.logger.warn(`Invoice ${row.invoiceNumber} marked sent but email dispatch failed: ${(e as Error).message}`);
      }
    }
    this.events?.emit('invoice.sent', { organizationId: row.organizationId, invoiceId: row.id, invoiceNumber: row.invoiceNumber });
    return toInvoiceDto(row);
  }

  /** Marks an unpaid invoice void (kept for the number sequence; balance cleared). */
  void(user: RequestUser, id: string): Promise<InvoiceResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.invoices.lock(orgId, id, db);
      const before = await this.invoices.findOneOrFail(orgId, id, db);
      assertTransition(before.status, 'void');
      if (before.amountPaid.gt(0)) {
        throw new ConflictException({ message: 'An invoice with recorded payments cannot be voided', details: { amountPaid: before.amountPaid.toFixed(2) } });
      }
      const after = await this.invoices.update(orgId, id, { status: 'void', voidedAt: new Date(), balanceDue: new Prisma.Decimal(0) }, db);
      await this.audit.record({ actor: user, action: 'void', entityType: 'invoice', entityId: id, before, after }, db);
      return toInvoiceDto(after);
    });
  }

  /** POST /invoices/:id/payments. TDS settles the invoice like cash (counts towards amountPaid). */
  async recordPayment(user: RequestUser, invoiceId: string, dto: CreatePaymentDto): Promise<PaymentResponseDto> {
    const result = await this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.invoices.lock(orgId, invoiceId, db);
      const invoice = await this.invoices.findOneOrFail(orgId, invoiceId, db);
      if (!COLLECTIBLE_STATUSES.includes(invoice.status)) {
        throw new ConflictException({
          message: invoice.status === 'draft' ? 'Send the invoice before recording payments' : `Cannot record a payment on a ${invoice.status} invoice`,
          details: { status: invoice.status },
        });
      }
      const amount = new Prisma.Decimal(dto.amount);
      const tds = new Prisma.Decimal(dto.tdsAmount ?? '0');
      const settled = amount.plus(tds);
      if (settled.lte(0)) throw new BadRequestException({ message: 'Payment must be greater than 0', details: { field: 'amount' } });
      if (settled.gt(invoice.balanceDue)) {
        throw new BadRequestException({
          message: `Payment (incl. TDS) of ${settled.toFixed(2)} exceeds the balance due of ${invoice.balanceDue.toFixed(2)}`,
          details: { field: 'amount', balanceDue: invoice.balanceDue.toFixed(2) },
        });
      }
      const paidAt = dto.paidAt ?? new Date();
      const payment = await this.payments.create(
        orgId,
        {
          invoiceId,
          clientId: invoice.clientId,
          recordedById: user.id,
          amount,
          tdsAmount: tds,
          method: dto.method,
          status: 'succeeded',
          paidAt,
          reference: dto.reference ?? null,
          notes: dto.notes ?? null,
        },
        db,
      );
      const settlement = applyPayment(invoice, settled);
      const after = await this.invoices.update(
        orgId,
        invoiceId,
        { amountPaid: settlement.amountPaid, balanceDue: settlement.balanceDue, status: settlement.status, paidAt: settlement.paid ? paidAt : null },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'payment', entityId: payment.id, after: payment }, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'invoice', entityId: invoiceId, before: invoice, after }, db);
      return { payment, after, paid: settlement.paid };
    });
    this.events?.emit('invoice.payment_recorded', { organizationId: user.organizationId, invoiceId, paymentId: result.payment.id });
    if (result.paid) this.events?.emit('invoice.paid', { organizationId: user.organizationId, invoiceId, invoiceNumber: result.after.invoiceNumber });
    return toPaymentDto(result.payment);
  }

  /** `POST /invoices/:id/payment-link`: a Razorpay Payment Link for the current balance due. */
  async createPaymentLink(user: RequestUser, invoiceId: string, dto: CreatePaymentLinkDto = {}): Promise<PaymentLinkResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const invoice = await this.invoices.findOneOrFail(orgId, invoiceId, db);
      if (!COLLECTIBLE_STATUSES.includes(invoice.status)) {
        throw new ConflictException({ message: `Cannot create a payment link for a ${invoice.status} invoice`, details: { status: invoice.status } });
      }
      if (invoice.balanceDue.lte(0)) throw new BadRequestException({ message: 'This invoice has no balance due' });
      let to: string | undefined = dto.email;
      let phone: string | undefined = dto.phone;
      if (!to || !phone) {
        const [contact] = await this.contacts.findMany(orgId, { where: { clientId: invoice.clientId }, orderBy: [{ isPrimary: 'desc' }], take: 1 }, db);
        to = to ?? contact?.email ?? undefined;
        phone = phone ?? contact?.phone ?? undefined;
      }
      const link = await this.razorpay.createPaymentLink({
        amount: invoice.balanceDue.toFixed(2),
        description: `Invoice ${invoice.invoiceNumber}`,
        referenceId: invoice.invoiceNumber,
        customerName: invoice.billingName ?? undefined,
        customerEmail: to,
        customerPhone: phone,
      });
      const after = await this.invoices.update(orgId, invoiceId, { razorpayPaymentLinkId: link.id, razorpayShortUrl: link.shortUrl }, db);
      await this.audit.record({ actor: user, action: 'invoice.payment_link_create', entityType: 'invoice', entityId: invoiceId, before: invoice, after }, db);
      return { id: link.id, shortUrl: link.shortUrl };
    });
  }

  /**
   * Webhook-originated payment (Razorpay `payment_link.paid` / `payment.captured`). Idempotent on
   * `providerPaymentId`; a second delivery for the same payment is a silent no-op.
   */
  async recordProviderPayment(
    orgId: string,
    invoiceId: string,
    input: { amount: string; method: 'razorpay'; providerPaymentId: string; paidAt: Date },
    db: Db,
  ): Promise<{ recorded: boolean }> {
    if (await this.payments.findFirst(orgId, { providerPaymentId: input.providerPaymentId }, db)) return { recorded: false };
    await this.invoices.lock(orgId, invoiceId, db);
    const invoice = await this.invoices.findOneOrFail(orgId, invoiceId, db);
    if (!COLLECTIBLE_STATUSES.includes(invoice.status)) return { recorded: false };
    const amount = new Prisma.Decimal(input.amount);
    if (amount.lte(0)) return { recorded: false };
    const settledAmount = Prisma.Decimal.min(amount, invoice.balanceDue);
    const payment = await this.payments.create(
      orgId,
      { invoiceId, clientId: invoice.clientId, amount: settledAmount, method: input.method, status: 'succeeded', paidAt: input.paidAt, providerPaymentId: input.providerPaymentId },
      db,
    );
    const settlement = applyPayment(invoice, settledAmount);
    const after = await this.invoices.update(
      orgId,
      invoiceId,
      { amountPaid: settlement.amountPaid, balanceDue: settlement.balanceDue, status: settlement.status, paidAt: settlement.paid ? input.paidAt : null },
      db,
    );
    await this.audit.record({ actor: systemActor(orgId), action: 'create', entityType: 'payment', entityId: payment.id, after: payment }, db);
    await this.audit.record({ actor: systemActor(orgId), action: 'update', entityType: 'invoice', entityId: invoiceId, before: invoice, after }, db);
    if (settlement.paid) this.events?.emit('invoice.paid', { organizationId: orgId, invoiceId, invoiceNumber: after.invoiceNumber });
    this.events?.emit('invoice.payment_recorded', { organizationId: orgId, invoiceId, paymentId: payment.id });
    return { recorded: true };
  }

  // -------------------------------------------------------------------------
  // System jobs
  // -------------------------------------------------------------------------

  /** Daily job: sent / partially_paid invoices past their due date become `overdue`; emits `invoice.overdue`. */
  async markOverdue(now: Date = new Date()): Promise<number> {
    const candidates = await this.invoices.findOverdueCandidates(now);
    let count = 0;
    for (const c of candidates) {
      const changed = await this.tx.run(async (db) => {
        const n = await this.invoices.markOverdue([c.id], db);
        if (n > 0) {
          await this.audit.record(
            { actor: systemActor(c.organizationId), action: 'invoice.overdue', entityType: 'invoice', entityId: c.id, after: { status: 'overdue' } },
            db,
          );
        }
        return n;
      });
      if (changed > 0) {
        count += changed;
        this.events?.emit('invoice.overdue', {
          organizationId: c.organizationId,
          invoiceId: c.id,
          invoiceNumber: c.invoiceNumber,
          clientId: c.clientId,
          balanceDue: c.balanceDue.toFixed(2),
          dueDate: c.dueDate.toISOString(),
        });
      }
    }
    if (count > 0) this.logger.log(`Marked ${count} invoice(s) overdue`);
    return count;
  }

  // -------------------------------------------------------------------------
  // helpers
  // -------------------------------------------------------------------------

  private totalsColumns(parts: ReturnType<typeof buildInvoiceParts>) {
    const t = parts.totals;
    return {
      subtotal: t.subtotal,
      discountTotal: t.discountTotal,
      cgstTotal: t.cgstTotal,
      sgstTotal: t.sgstTotal,
      igstTotal: t.igstTotal,
      taxTotal: t.taxTotal,
      roundOff: new Prisma.Decimal(0),
      total: t.total,
    };
  }

  private assertDates(issueDate: Date, dueDate: Date): void {
    if (dueDate.getTime() < issueDate.getTime() - DAY_MS) {
      throw new BadRequestException({ message: 'dueDate cannot be before issueDate', details: { field: 'dueDate' } });
    }
  }

  private async assertRefs(orgId: string, input: InvoiceInput, db: Db): Promise<void> {
    if (input.projectId) {
      const project = await this.projects.findOne(orgId, input.projectId, db);
      if (!project || project.clientId !== input.clientId) {
        throw new BadRequestException({ message: 'projectId not found for this client', details: { field: 'projectId' } });
      }
    }
    for (const [idx, item] of input.items.entries()) {
      if (item.taxId && !(await this.taxes.exists(orgId, item.taxId, db))) {
        throw new BadRequestException({ message: 'taxId not found', details: { field: `items.${idx}.taxId` } });
      }
      if (item.serviceId && !(await this.services.exists(orgId, item.serviceId, db))) {
        throw new BadRequestException({ message: 'serviceId not found', details: { field: `items.${idx}.serviceId` } });
      }
    }
  }

  private async queueEmail(user: RequestUser, invoice: InvoiceRow, dto: SendInvoiceDto, db: Db): Promise<string | null> {
    const orgId = user.organizationId;
    let to = dto.to;
    if (!to) {
      const [contact] = await this.contacts.findMany(
        orgId,
        { where: { clientId: invoice.clientId, email: { not: null } }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], take: 1 },
        db,
      );
      to = contact?.email ?? (await this.clients.findOne(orgId, invoice.clientId, db))?.email ?? undefined;
    }
    if (!to) {
      this.logger.warn(`Invoice ${invoice.invoiceNumber}: no recipient email on client; marked sent without emailing`);
      return null;
    }
    const org = await this.orgs.findOrFail(orgId, db);
    const subject = `Invoice ${invoice.invoiceNumber} from ${org.name}`;
    const html = renderInvoiceEmail(org.name, invoice, dto.message);
    const message = await this.email.queueEmail({ organizationId: orgId, userId: user.id }, { to, cc: dto.cc, subject, html, clientId: invoice.clientId }, db);
    return message.id;
  }
}

const escapeHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function renderInvoiceEmail(orgName: string, invoice: Pick<InvoiceRow, 'invoiceNumber' | 'total' | 'balanceDue' | 'dueDate' | 'billingName'>, message?: string): string {
  const due = invoice.dueDate.toISOString().slice(0, 10);
  return [
    `<p>Dear ${escapeHtml(invoice.billingName ?? 'Customer')},</p>`,
    message ? `<p>${escapeHtml(message)}</p>` : '',
    `<p>Please find invoice <strong>${escapeHtml(invoice.invoiceNumber)}</strong> for INR ${invoice.total.toFixed(2)}.`,
    `Amount due: INR ${invoice.balanceDue.toFixed(2)} by ${due}.</p>`,
    `<p>You can also view it in the client portal.</p>`,
    `<p>Regards,<br/>${escapeHtml(orgName)}</p>`,
  ].join('\n');
}
