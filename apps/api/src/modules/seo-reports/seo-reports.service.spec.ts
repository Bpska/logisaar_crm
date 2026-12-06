import { BadRequestException } from '@nestjs/common';
import type { RequestUser } from '../../common/types/request-user';
import { SeoReportsService } from './seo-reports.service';
import type { SeoReportRow } from './seo-reports.repository';

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACTOR: RequestUser = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', organizationId: ORG, organizationSlug: 'acme', email: 'pm@acme.test', name: 'PM',
  avatarUrl: null, roleId: 'r1', roleName: 'manager', isPortalUser: false, clientId: null, permissions: ['seo_reports:read', 'seo_reports:write'],
};

function row(overrides: Partial<SeoReportRow> = {}): SeoReportRow {
  return {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', organizationId: ORG, clientId: CLIENT, period: '2026-10', metrics: { leadsGenerated: 9 },
    reportUrl: null, fileId: null, publishedAt: null, createdById: ACTOR.id, createdAt: new Date('2026-10-28'), updatedAt: new Date('2026-10-28'), deletedAt: null,
    client: { id: CLIENT, name: 'CarePlus Hospitals' }, createdBy: null,
    ...overrides,
  } as SeoReportRow;
}

function setup() {
  const tx = {};
  const reports = {
    findPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    findOneOrFail: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
  };
  const clients = { exists: jest.fn().mockResolvedValue(true) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const service = new SeoReportsService(reports as never, clients as never, audit as never, transactions as never);
  return { service, reports, clients, audit };
}

describe('SeoReportsService.create', () => {
  it('rejects an unknown clientId before writing anything', async () => {
    const { service, clients, reports } = setup();
    clients.exists.mockResolvedValue(false);
    await expect(service.create(ACTOR, { clientId: CLIENT, period: '2026-10' })).rejects.toBeInstanceOf(BadRequestException);
    expect(reports.create).not.toHaveBeenCalled();
  });

  it('creates a draft (no publishedAt) by default and defaults metrics to {}', async () => {
    const { service, reports } = setup();
    reports.create.mockResolvedValue(row({ publishedAt: null }));
    const dto = await service.create(ACTOR, { clientId: CLIENT, period: '2026-10' });
    expect(reports.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ clientId: CLIENT, period: '2026-10', metrics: {}, createdById: ACTOR.id }), expect.anything());
    expect(dto.publishedAt).toBeNull();
  });
});

describe('SeoReportsService.publish', () => {
  it('sets publishedAt and audits the publish separately from a generic update', async () => {
    const { service, reports, audit } = setup();
    reports.findOneOrFail.mockResolvedValue(row());
    reports.update.mockResolvedValue(row({ publishedAt: new Date('2026-11-01') }));
    const dto = await service.publish(ACTOR, row().id);
    expect(reports.update).toHaveBeenCalledWith(ORG, row().id, { publishedAt: expect.any(Date) }, expect.anything());
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'seo_report.publish' }), expect.anything());
    expect(dto.publishedAt).toBe('2026-11-01T00:00:00.000Z');
  });
});
