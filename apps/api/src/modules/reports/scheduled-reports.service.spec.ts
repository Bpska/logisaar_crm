import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Permission } from '@logisaar/shared-types';
import type { AuditService } from '../../common/audit/audit.service';
import type { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { PrincipalService } from '../auth/principal.service';
import type { EmailProvider } from '../email/email-provider';
import type { CustomReportsService } from './custom-reports.service';
import type { ReportsService } from './reports.service';
import type { ScheduledReportsRepository } from './scheduled-reports.repository';
import { addPeriod, nextRunAfter, normalizeFilters, rangeFor, ScheduledReportsService } from './scheduled-reports.service';

const ORG = 'org-1';
const mkUser = (permissions: Permission[] = ['reports:read', 'reports:write', 'invoices:read', 'leads:read']): RequestUser =>
  ({ id: 'user-1', organizationId: ORG, roleName: 'admin', isPortalUser: false, permissions }) as RequestUser;
const NOW = new Date('2026-11-06T09:00:00Z');

function schedule(over: Record<string, unknown> = {}) {
  return {
    id: 'sr-1',
    organizationId: ORG,
    name: 'Weekly sales',
    reportType: 'sales',
    filters: { rangeDays: 7 },
    recipients: ['a@example.com', 'b@example.com'],
    frequency: 'weekly',
    format: 'csv',
    lastRunAt: null,
    nextRunAt: new Date('2026-11-06T08:00:00Z'),
    createdById: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...over,
  };
}

function setup() {
  const repo = {
    findPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    findOneOrFail: jest.fn().mockResolvedValue(schedule()),
    create: jest.fn().mockImplementation((_o: string, data: Record<string, unknown>) => Promise.resolve(schedule({ ...data, filters: data.filters ?? null }))),
    update: jest.fn().mockImplementation((_o: string, _id: string, data: Record<string, unknown>) => Promise.resolve(schedule(data))),
    softDelete: jest.fn().mockResolvedValue(schedule()),
    findDue: jest.fn().mockResolvedValue([]),
    claim: jest.fn().mockResolvedValue(true),
  };
  const reports = {
    sales: jest.fn().mockResolvedValue({ range: { from: 'a', to: 'b' }, leadsBySource: [{ source: 'event', count: 2 }] }),
    invoiceAgeing: jest.fn().mockResolvedValue({ totals: { current: '0.00' }, clients: [] }),
  };
  const customReports = {
    findSaved: jest.fn().mockResolvedValue(null),
    execute: jest.fn(),
    definitionOf: jest.fn((r: { entity: string; fields: string[] }) => ({ entity: r.entity, fields: r.fields })),
    buildQuery: jest.fn(),
    toTables: jest.fn().mockReturnValue([{ title: 'Custom', rows: [{ name: 'Lead A' }] }]),
  };
  const principals = { load: jest.fn().mockResolvedValue(mkUser()) };
  const email = { send: jest.fn().mockResolvedValue({ providerMessageId: 'm-1' }) };
  const config = { get: jest.fn().mockReturnValue(undefined) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const service = new ScheduledReportsService(
    repo as unknown as ScheduledReportsRepository,
    reports as unknown as ReportsService,
    customReports as unknown as CustomReportsService,
    principals as unknown as PrincipalService,
    email as unknown as EmailProvider,
    config as unknown as ConfigService,
    audit as unknown as AuditService,
    tx as unknown as TransactionService,
  );
  return { service, repo, reports, customReports, principals, email, audit };
}

describe('schedule arithmetic (pure)', () => {
  it('adds one period; monthly clamps to the end of shorter months', () => {
    expect(addPeriod('daily', new Date('2026-01-31T09:00:00Z')).toISOString()).toBe('2026-02-01T09:00:00.000Z');
    expect(addPeriod('weekly', new Date('2026-01-31T09:00:00Z')).toISOString()).toBe('2026-02-07T09:00:00.000Z');
    expect(addPeriod('monthly', new Date('2026-01-31T09:00:00Z')).toISOString()).toBe('2026-02-28T09:00:00.000Z');
    expect(addPeriod('monthly', new Date('2026-12-15T09:00:00Z')).toISOString()).toBe('2027-01-15T09:00:00.000Z');
  });

  it('skips missed periods so a long outage sends one catch-up run', () => {
    const next = nextRunAfter('daily', new Date('2026-10-01T08:00:00Z'), NOW);
    expect(next.toISOString()).toBe('2026-11-07T08:00:00.000Z');
    expect(nextRunAfter('weekly', new Date('2026-11-06T08:00:00Z'), NOW).toISOString()).toBe('2026-11-13T08:00:00.000Z');
  });

  it('validates filters per report type', () => {
    expect(normalizeFilters('sales', { rangeDays: 30 })).toEqual({ rangeDays: 30 });
    expect(normalizeFilters('sales', undefined)).toBeNull();
    expect(() => normalizeFilters('sales', { rangeDays: 0 })).toThrow(BadRequestException);
    expect(() => normalizeFilters('sales', { rangeDays: 1.5 })).toThrow(BadRequestException);
    expect(() => normalizeFilters('dashboard', { rangeDays: 7 })).toThrow(BadRequestException);
    expect(() => normalizeFilters('sales', { from: '2020-01-01' })).toThrow(BadRequestException);
    expect(() => normalizeFilters('custom', {})).toThrow(BadRequestException);
    const id = '11111111-2222-4333-8444-555555555555';
    expect(normalizeFilters('custom', { customReportId: id })).toEqual({ customReportId: id });
  });

  it('turns rangeDays into a window ending now', () => {
    expect(rangeFor({ rangeDays: 1 }, NOW)).toEqual({ from: new Date('2026-11-05T09:00:00Z'), to: NOW });
    expect(rangeFor(null, NOW)).toEqual({});
  });
});

describe('ScheduledReportsService', () => {
  it('create defaults nextRunAt to one period out, dedupes recipients and audits', async () => {
    const { service, repo, audit } = setup();
    const res = await service.create(mkUser(), { name: 'Weekly', reportType: 'sales', recipients: ['A@x.com', 'a@x.com', 'b@x.com'], frequency: 'weekly' }, NOW);
    expect(repo.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ recipients: ['a@x.com', 'b@x.com'], format: 'csv', nextRunAt: new Date('2026-11-13T09:00:00Z'), createdById: 'user-1' }), {});
    expect(res.nextRunAt).toBe('2026-11-13T09:00:00.000Z');
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'scheduled_report.create' }), {});
  });

  it('create refuses a report the creator cannot see', async () => {
    const { service, repo } = setup();
    await expect(service.create(mkUser(['reports:read', 'reports:write']), { name: 'Ageing', reportType: 'invoices_ageing', recipients: ['a@x.com'], frequency: 'daily' }, NOW)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create(mkUser(), { name: 'C', reportType: 'custom', filters: { customReportId: '11111111-2222-4333-8444-555555555555' }, recipients: ['a@x.com'], frequency: 'daily' }, NOW)).rejects.toBeInstanceOf(BadRequestException);
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('processDue claims, runs as the creator and emails each recipient the attachment', async () => {
    const { service, repo, reports, principals, email } = setup();
    repo.findDue.mockResolvedValue([schedule()]);
    expect(await service.processDue(NOW)).toBe(1);
    expect(repo.claim).toHaveBeenCalledWith(ORG, 'sr-1', new Date('2026-11-06T08:00:00Z'), new Date('2026-11-13T08:00:00Z'), NOW);
    expect(principals.load).toHaveBeenCalledWith('user-1', ORG);
    expect(reports.sales).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' }), { from: new Date('2026-10-30T09:00:00Z'), to: NOW }, NOW);
    expect(email.send).toHaveBeenCalledTimes(2);
    const msg = email.send.mock.calls[0][0] as { to: string; subject: string; html: string; attachments: { filename: string; contentType: string; content: Buffer }[] };
    expect(msg.to).toBe('a@example.com');
    expect(msg.subject).toBe('Weekly sales (2026-11-06)');
    expect(msg.html).toContain('leadsBySource');
    expect(msg.attachments[0]).toMatchObject({ filename: 'weekly-sales-2026-11-06.csv', contentType: 'text/csv; charset=utf-8' });
    expect(msg.attachments[0]?.content.toString()).toContain('event');
  });

  it('processDue skips a schedule another instance claimed, and one whose creator is gone', async () => {
    const { service, repo, principals, email } = setup();
    repo.findDue.mockResolvedValue([schedule(), schedule({ id: 'sr-2' })]);
    repo.claim.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    principals.load.mockResolvedValue(null);
    expect(await service.processDue(NOW)).toBe(0);
    expect(principals.load).toHaveBeenCalledTimes(1);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('processDue keeps going when one report fails (all recipients failing counts as a failure)', async () => {
    const { service, repo, email } = setup();
    repo.findDue.mockResolvedValue([schedule({ id: 'sr-1' }), schedule({ id: 'sr-2', recipients: ['c@example.com'] })]);
    email.send.mockRejectedValueOnce(new Error('smtp down')).mockRejectedValueOnce(new Error('smtp down'));
    expect(await service.processDue(NOW)).toBe(1);
    expect(email.send).toHaveBeenCalledTimes(3);
  });

  it('runs a custom schedule through the saved custom report as the principal', async () => {
    const { service, repo, customReports, email } = setup();
    const id = '11111111-2222-4333-8444-555555555555';
    const saved = { id, entity: 'leads', fields: ['name'], name: 'Leads' };
    customReports.findSaved.mockResolvedValue(saved);
    customReports.execute.mockResolvedValue({ rows: [{ name: 'Lead A' }], columns: ['name'] });
    repo.findOneOrFail.mockResolvedValue(schedule({ reportType: 'custom', filters: { customReportId: id }, format: 'pdf', recipients: ['a@example.com'] }));
    const res = await service.runNow(mkUser(), 'sr-1', NOW);
    expect(customReports.buildQuery).toHaveBeenCalled();
    expect(customReports.execute).toHaveBeenCalledWith(expect.objectContaining({ id: 'user-1' }), { entity: 'leads', fields: ['name'] });
    expect(res).toMatchObject({ id: 'sr-1', fileName: 'weekly-sales-2026-11-06.pdf', emailsQueued: 1, lastRunAt: NOW.toISOString() });
    expect(repo.update).toHaveBeenCalledWith(ORG, 'sr-1', { lastRunAt: NOW });
    const att = (email.send.mock.calls[0][0] as { attachments: { content: Buffer }[] }).attachments[0];
    expect(att?.content.subarray(0, 4).toString()).toBe('%PDF');
  });
});
