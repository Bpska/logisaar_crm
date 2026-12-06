import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RequestUser } from '../../common/types/request-user';
import type { ListInvoicesQueryDto } from './dto/list-invoices-query.dto';
import type { InvoiceRow } from './invoices.repository';
import { buildInvoiceFilters, InvoicesService } from './invoices.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENT = '22222222-2222-4222-8222-222222222222';
const ACTOR: RequestUser = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  organizationId: ORG,
  organizationSlug: 'acme',
  email: 'a@acme.test',
  name: 'Actor One',
  avatarUrl: null,
  roleId: 'r1',
  roleName: 'admin',
  isPortalUser: false,
  clientId: null,
  permissions: ['invoices:read', 'invoices:write', 'payments:write'],
};
const D = (v: string) => new Prisma.Decimal(v);

function invoiceRow(overrides: Partial<InvoiceRow> = {}): InvoiceRow {
  const now = new Date('2026-11-01T10:00:00Z');
  return {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    organizationId: ORG,
    invoiceNumber: 'LT/2026-27/0001',
    clientId: CLIENT,
    projectId: null,
    recurringInvoiceId: null,
    createdById: ACTOR.id,
    status: 'sent',
    currency: 'INR',
    issueDate: now,
    dueDate: new Date('2026-11-16T10:00:00Z'),
    subtotal: D('1000'),
    discountTotal: D('0'),
    cgstTotal: D('90'),
    sgstTotal: D('90'),
    igstTotal: D('0'),
    taxTotal: D('180'),
    roundOff: D('0'),
    total: D('1180'),
    amountPaid: D('0'),
    balanceDue: D('1180'),
    placeOfSupply: '21-Odisha',
    isInterState: false,
    supplierGstin: null,
    billingName: 'Client',
    billingGstin: null,
    billingStateCode: '21',
    billingAddress: null,
    notes: null,
    terms: null,
    sentAt: now,
    paidAt: null,
    voidedAt: null,
    publicToken: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    client: { id: CLIENT, name: 'Client', gstin: null },
    items: [],
    payments: [],
    ...overrides,
  } as InvoiceRow;
}

function setup() {
  const tx = {};
  const invoices = {
    findOneOrFail: jest.fn(),
    lock: jest.fn().mockResolvedValue(undefined),
    update: jest.fn(),
    findOverdueCandidates: jest.fn(),
    markOverdue: jest.fn(),
    findPage: jest.fn(),
  };
  const payments = { create: jest.fn(), findPage: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const events = { emit: jest.fn() };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const service = new InvoicesService(
    invoices as never, payments as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never,
    {} as never, {} as never, audit as never, transactions as never, events as never,
  );
  return { service, tx, invoices, payments, audit, events };
}

describe('InvoicesService.recordPayment (status transitions)', () => {
  const paymentRow = (amount: string, tds = '0') => ({
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', invoiceId: 'x', clientId: CLIENT, amount: D(amount), tdsAmount: D(tds), method: 'upi',
    status: 'succeeded', reference: null, notes: null, recordedBy: null, paidAt: new Date(), createdAt: new Date(),
  });

  it('sent -> partially_paid on a part payment, balance reduced', async () => {
    const { service, invoices, payments, events } = setup();
    const inv = invoiceRow();
    invoices.findOneOrFail.mockResolvedValue(inv);
    payments.create.mockResolvedValue(paymentRow('500'));
    invoices.update.mockResolvedValue(invoiceRow({ status: 'partially_paid' }));
    await service.recordPayment(ACTOR, inv.id, { amount: '500', method: 'upi' });
    const patch = invoices.update.mock.calls[0]![2] as Record<string, Prisma.Decimal | string | null>;
    expect(patch.status).toBe('partially_paid');
    expect((patch.amountPaid as Prisma.Decimal).toFixed(2)).toBe('500.00');
    expect((patch.balanceDue as Prisma.Decimal).toFixed(2)).toBe('680.00');
    expect(patch.paidAt).toBeNull();
    expect(events.emit).toHaveBeenCalledWith('invoice.payment_recorded', expect.anything());
    expect(events.emit).not.toHaveBeenCalledWith('invoice.paid', expect.anything());
  });

  it('partially_paid -> paid when cash + TDS covers the balance; emits invoice.paid', async () => {
    const { service, invoices, payments, events, audit } = setup();
    const inv = invoiceRow({ status: 'partially_paid', amountPaid: D('500'), balanceDue: D('680') });
    invoices.findOneOrFail.mockResolvedValue(inv);
    payments.create.mockResolvedValue(paymentRow('600', '80'));
    invoices.update.mockResolvedValue(invoiceRow({ status: 'paid' }));
    await service.recordPayment(ACTOR, inv.id, { amount: '600', tdsAmount: '80', method: 'bank_transfer' });
    const patch = invoices.update.mock.calls[0]![2] as Record<string, Prisma.Decimal | string | Date | null>;
    expect(patch.status).toBe('paid');
    expect((patch.balanceDue as Prisma.Decimal).toFixed(2)).toBe('0.00');
    expect((patch.amountPaid as Prisma.Decimal).toFixed(2)).toBe('1180.00');
    expect(patch.paidAt).toBeInstanceOf(Date);
    expect(events.emit).toHaveBeenCalledWith('invoice.paid', expect.objectContaining({ invoiceId: inv.id }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'payment', action: 'create' }), expect.anything());
  });

  it('locks the invoice row before reading it', async () => {
    const { service, invoices, payments } = setup();
    invoices.findOneOrFail.mockResolvedValue(invoiceRow());
    payments.create.mockResolvedValue(paymentRow('1'));
    invoices.update.mockResolvedValue(invoiceRow());
    await service.recordPayment(ACTOR, 'id', { amount: '1', method: 'cash' });
    expect(invoices.lock.mock.invocationCallOrder[0]).toBeLessThan(invoices.findOneOrFail.mock.invocationCallOrder[0]!);
  });

  it('rejects payments on draft, paid and void invoices (409)', async () => {
    for (const status of ['draft', 'paid', 'void'] as const) {
      const { service, invoices, payments } = setup();
      invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status }));
      await expect(service.recordPayment(ACTOR, 'id', { amount: '10', method: 'cash' })).rejects.toBeInstanceOf(ConflictException);
      expect(payments.create).not.toHaveBeenCalled();
    }
  });

  it('rejects overpayment (cash + TDS above the balance) and zero payments (400)', async () => {
    const { service, invoices, payments } = setup();
    invoices.findOneOrFail.mockResolvedValue(invoiceRow());
    await expect(service.recordPayment(ACTOR, 'id', { amount: '1180', tdsAmount: '0.01', method: 'cash' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.recordPayment(ACTOR, 'id', { amount: '0', method: 'cash' })).rejects.toBeInstanceOf(BadRequestException);
    expect(payments.create).not.toHaveBeenCalled();
  });
});

describe('InvoicesService.void', () => {
  it('voids an unpaid invoice and clears the balance', async () => {
    const { service, invoices } = setup();
    invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status: 'sent' }));
    invoices.update.mockResolvedValue(invoiceRow({ status: 'void' }));
    const dto = await service.void(ACTOR, 'id');
    expect(dto.status).toBe('void');
    expect((invoices.update.mock.calls[0]![2] as { balanceDue: Prisma.Decimal }).balanceDue.toFixed(2)).toBe('0.00');
  });

  it('refuses paid invoices and invoices with payments', async () => {
    const a = setup();
    a.invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status: 'paid' }));
    await expect(a.service.void(ACTOR, 'id')).rejects.toBeInstanceOf(ConflictException);
    const b = setup();
    b.invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status: 'partially_paid', amountPaid: D('10') }));
    await expect(b.service.void(ACTOR, 'id')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('InvoicesService.update / remove guards', () => {
  it('non-draft invoices reject item and client changes', async () => {
    const { service, invoices } = setup();
    invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status: 'sent' }));
    await expect(service.update(ACTOR, 'id', { items: [{ description: 'x', unitPrice: '1' }] })).rejects.toBeInstanceOf(ConflictException);
  });

  it('non-draft invoices still accept notes / dueDate', async () => {
    const { service, invoices } = setup();
    invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status: 'sent' }));
    invoices.update.mockResolvedValue(invoiceRow({ notes: 'hi' }));
    await service.update(ACTOR, 'id', { notes: 'hi' });
    expect(invoices.update).toHaveBeenCalledWith(ORG, 'id', { notes: 'hi' }, expect.anything());
  });

  it('only draft or void invoices can be deleted', async () => {
    const { service, invoices } = setup();
    invoices.findOneOrFail.mockResolvedValue(invoiceRow({ status: 'sent' }));
    await expect(service.remove(ACTOR, 'id')).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('InvoicesService.markOverdue', () => {
  it('flips candidates, audits them and emits invoice.overdue', async () => {
    const { service, invoices, events, audit } = setup();
    invoices.findOverdueCandidates.mockResolvedValue([
      { id: 'i1', organizationId: ORG, invoiceNumber: 'LT/2026-27/0001', clientId: CLIENT, balanceDue: D('100'), dueDate: new Date('2026-10-01') },
      { id: 'i2', organizationId: ORG, invoiceNumber: 'LT/2026-27/0002', clientId: CLIENT, balanceDue: D('50'), dueDate: new Date('2026-10-02') },
    ]);
    invoices.markOverdue.mockResolvedValueOnce(1).mockResolvedValueOnce(0); // i2 was paid in the meantime
    expect(await service.markOverdue(new Date('2026-11-03'))).toBe(1);
    expect(events.emit).toHaveBeenCalledTimes(1);
    expect(events.emit).toHaveBeenCalledWith('invoice.overdue', expect.objectContaining({ invoiceId: 'i1', balanceDue: '100.00' }));
    expect(audit.record).toHaveBeenCalledTimes(1);
  });
});

describe('buildInvoiceFilters', () => {
  const base = { page: 1, pageSize: 20 } as ListInvoicesQueryDto;
  it('is empty with no filters', () => expect(buildInvoiceFilters(base)).toEqual({}));
  it('combines status, client, ranges and overdue', () => {
    const now = new Date('2026-11-03T00:00:00Z');
    const from = new Date('2026-04-01');
    const to = new Date('2027-03-31');
    expect(
      buildInvoiceFilters({ ...base, status: ['sent'], clientId: CLIENT, issueFrom: from, issueTo: to, overdue: true } as ListInvoicesQueryDto, now),
    ).toEqual({
      AND: [
        { status: { in: ['sent'] } },
        { clientId: CLIENT },
        { status: { in: ['sent', 'partially_paid', 'overdue'] } },
        { dueDate: { lt: now } },
        { balanceDue: { gt: 0 } },
        { issueDate: { gte: from, lte: to } },
      ],
    });
  });
});
