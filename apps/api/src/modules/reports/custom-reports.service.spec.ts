import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Permission } from '@logisaar/shared-types';
import type { AuditService } from '../../common/audit/audit.service';
import type { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { buildCustomReportQuery } from './custom-report-builder';
import type { CustomReportQueryRunner, CustomReportsRepository } from './custom-reports.repository';
import { CustomReportsService, recordScopeFor, shapeGroupedRows, shapePlainRows } from './custom-reports.service';
import { MAX_CUSTOM_REPORT_ROWS } from './dto/custom-report.dto';

const ORG = 'org-1';
const ALL: Permission[] = ['reports:read', 'reports:write', 'leads:read', 'clients:read', 'projects:read', 'invoices:read', 'tasks:read'];
const mkUser = (permissions: Permission[] = ALL, roleName = 'admin'): RequestUser => ({ id: 'user-1', organizationId: ORG, roleName, permissions }) as RequestUser;

function setup() {
  const now = new Date('2026-11-01T00:00:00Z');
  const repo = {
    findOneOrFail: jest.fn(),
    findOne: jest.fn(),
    findPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    create: jest.fn().mockImplementation((_o: string, data: Record<string, unknown>) =>
      Promise.resolve({ id: 'cr-1', organizationId: ORG, filters: null, groupBy: null, createdById: null, createdAt: now, updatedAt: now, deletedAt: null, ...data }),
    ),
    update: jest.fn().mockImplementation((_o: string, id: string, data: Record<string, unknown>) =>
      Promise.resolve({ id, organizationId: ORG, name: 'Saved', createdById: 'user-1', createdAt: now, updatedAt: now, deletedAt: null, ...data, filters: data.filters === Prisma.DbNull ? null : data.filters }),
    ),
    softDelete: jest.fn().mockResolvedValue({ id: 'cr-1' }),
  };
  const runner = { findRows: jest.fn().mockResolvedValue([]), groupRows: jest.fn().mockResolvedValue([]) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const service = new CustomReportsService(
    repo as unknown as CustomReportsRepository,
    runner as unknown as CustomReportQueryRunner,
    audit as unknown as AuditService,
    tx as unknown as TransactionService,
  );
  return { service, repo, runner, audit, now };
}

describe('custom report shaping (pure)', () => {
  it('orders plain rows by the requested fields and serialises Decimal / Date', () => {
    const q = buildCustomReportQuery({ entity: 'invoices', fields: ['total', 'invoiceNumber', 'issueDate'] });
    const rows = shapePlainRows(q, [{ invoiceNumber: 'INV-1', issueDate: new Date('2026-01-02T00:00:00Z'), total: new Prisma.Decimal('1180.5') }]);
    expect(Object.keys(rows[0] as object)).toEqual(['total', 'invoiceNumber', 'issueDate']);
    expect(rows[0]).toEqual({ total: '1180.50', invoiceNumber: 'INV-1', issueDate: '2026-01-02T00:00:00.000Z' });
  });

  it('flattens groupBy output into count / <field>_sum columns, largest group first', () => {
    const q = buildCustomReportQuery({ entity: 'leads', fields: ['status', 'estimatedValue'], groupBy: 'status' });
    const out = shapeGroupedRows(q, [
      { status: 'new', _count: { _all: 1 }, _sum: { estimatedValue: new Prisma.Decimal(100) } },
      { status: 'won', _count: { _all: 3 }, _sum: { estimatedValue: null } },
    ]);
    expect(out.columns).toEqual(['status', 'count', 'estimatedValue_sum']);
    expect(out.rows).toEqual([
      { status: 'won', count: 3, estimatedValue_sum: null },
      { status: 'new', count: 1, estimatedValue_sum: '100.00' },
    ]);
  });

  it('applies "own records only" scope for sales (leads) and developers (projects / tasks)', () => {
    expect(recordScopeFor(mkUser(['leads:read'], 'sales'), 'leads')).toEqual({ ownerId: 'user-1' });
    expect(recordScopeFor(mkUser(['leads:read', 'leads:manage'], 'sales'), 'leads')).toBeUndefined();
    expect(recordScopeFor(mkUser(['projects:read'], 'developer'), 'projects')).toHaveProperty('OR');
    expect(recordScopeFor(mkUser(['tasks:read'], 'developer'), 'tasks')).toHaveProperty('OR');
    expect(recordScopeFor(mkUser(ALL), 'invoices')).toBeUndefined();
  });
});

describe('CustomReportsService', () => {
  it('lists only the entities the caller can read', () => {
    const { service } = setup();
    expect(service.entities(mkUser(['reports:read', 'leads:read'])).map((e) => e.entity)).toEqual(['leads']);
  });

  it('rejects an entity the caller lacks the read permission for (403) before querying', async () => {
    const { service, runner } = setup();
    await expect(service.execute(mkUser(['reports:read', 'leads:read']), { entity: 'invoices', fields: ['total'] })).rejects.toBeInstanceOf(ForbiddenException);
    expect(runner.findRows).not.toHaveBeenCalled();
  });

  it('rejects unknown fields / filters (400) via the allow-list', async () => {
    const { service } = setup();
    await expect(service.execute(mkUser(), { entity: 'leads', fields: ['passwordHash'] })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.execute(mkUser(), { entity: 'leads', fields: ['name'], filters: { 'owner.passwordHash': 'x' } })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('runs plain rows with the record scope and flags truncation', async () => {
    const { service, runner } = setup();
    runner.findRows.mockResolvedValue(Array.from({ length: MAX_CUSTOM_REPORT_ROWS + 1 }, (_, i) => ({ name: `L${i}` })));
    const res = await service.execute(mkUser(['reports:read', 'leads:read'], 'sales'), { entity: 'leads', fields: ['name'], filters: { status: 'new' } });
    const [orgId, q, limit, scope] = runner.findRows.mock.calls[0] as [string, { where: object }, number, object];
    expect(orgId).toBe(ORG);
    expect(q.where).toEqual({ status: 'new' });
    expect(limit).toBe(MAX_CUSTOM_REPORT_ROWS);
    expect(scope).toEqual({ ownerId: 'user-1' });
    expect(res).toMatchObject({ entity: 'leads', columns: ['name'], rowCount: MAX_CUSTOM_REPORT_ROWS, truncated: true, groupBy: null });
  });

  it('run with `name` needs reports:write, and saves the definition when allowed', async () => {
    const { service, repo, audit } = setup();
    await expect(service.run(mkUser(['reports:read', 'leads:read']), { entity: 'leads', fields: ['name'], name: 'X' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(repo.create).not.toHaveBeenCalled();
    const res = await service.run(mkUser(), { entity: 'leads', fields: ['name', 'name'], name: 'My leads' });
    expect(repo.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ name: 'My leads', entity: 'leads', fields: ['name'], createdById: 'user-1' }), {});
    expect(res.saved).toMatchObject({ id: 'cr-1', name: 'My leads' });
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'custom_report.create' }), {});
  });

  it('update re-validates the merged definition and can clear filters / groupBy', async () => {
    const { service, repo, now } = setup();
    repo.findOneOrFail.mockResolvedValue({ id: 'cr-1', organizationId: ORG, name: 'Saved', entity: 'leads', fields: ['status'], filters: { status: 'new' }, groupBy: 'status', createdAt: now, updatedAt: now });
    await expect(service.update(mkUser(), 'cr-1', { groupBy: 'createdAt' })).rejects.toBeInstanceOf(BadRequestException);
    const out = await service.update(mkUser(), 'cr-1', { filters: null as unknown as undefined, groupBy: null as unknown as undefined });
    expect(repo.update).toHaveBeenLastCalledWith(ORG, 'cr-1', expect.objectContaining({ filters: Prisma.DbNull, groupBy: null, fields: ['status'] }), {});
    expect(out).toMatchObject({ filters: null, groupBy: null });
  });

  it('renders a CSV export in column order', async () => {
    const { service, runner } = setup();
    runner.groupRows.mockResolvedValue([{ status: 'won', _count: { _all: 2 } }]);
    const res = await service.execute(mkUser(), { entity: 'leads', fields: ['status'], groupBy: 'status' });
    const file = await service.render('Leads by status', res, 'csv', new Date('2026-11-06T00:00:00Z'));
    expect(file.fileName).toBe('leads-by-status-2026-11-06.csv');
    expect(file.content.toString('utf8')).toBe('status,count\r\nwon,2');
    const pdf = await service.render('Leads by status', res, 'pdf');
    expect(pdf.contentType).toBe('application/pdf');
    expect(pdf.content.subarray(0, 4).toString()).toBe('%PDF');
  });
});
