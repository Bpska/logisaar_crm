import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { RequestUser } from '../../common/types/request-user';
import { PortalService, portalScope } from './portal.service';
import { toPortalApprovalStatus } from './portal.mapper';

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLIENT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MILESTONE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const user = (over: Partial<RequestUser> = {}): RequestUser => ({
  id: 'uuuuuuuu-uuuu-4uuu-8uuu-uuuuuuuuuuuu', organizationId: ORG, organizationSlug: 'acme', email: 'p@client.test', name: 'Portal User',
  avatarUrl: null, roleId: 'r', roleName: 'client', isPortalUser: true, clientId: CLIENT_A,
  permissions: ['projects:read', 'invoices:read', 'files:read'], ...over,
});
const staff = user({ isPortalUser: false, clientId: null, roleName: 'admin' });

function setup() {
  const tx = {};
  const portal = {
    findClient: jest.fn().mockResolvedValue({ id: CLIENT_A, portalEnabled: true }),
    projectsPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    filesPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    approvalsPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
    findApproval: jest.fn(),
    decide: jest.fn(),
    findUser: jest.fn(),
    findOrganization: jest.fn(),
    findOrganizationBySlug: jest.fn(),
    seoReportsPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }),
  };
  const invoices = { findPage: jest.fn().mockResolvedValue({ rows: [], total: 0 }), findFirst: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const activity = { log: jest.fn().mockResolvedValue(undefined) };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const storage = { downloadUrl: jest.fn().mockResolvedValue('https://files.example.test/signed') };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const service = new PortalService(portal as never, invoices as never, audit as never, activity as never, notifications as never, storage as never, transactions as never);
  return { service, tx, portal, invoices, audit, activity, notifications, storage };
}

describe('portalScope', () => {
  it('returns the org/client/user of a portal user', () => {
    expect(portalScope(user())).toEqual({ orgId: ORG, clientId: CLIENT_A, userId: user().id });
  });
  it('rejects staff and client-less portal users with 403', () => {
    expect(() => portalScope(staff)).toThrow(ForbiddenException);
    expect(() => portalScope(user({ clientId: null }))).toThrow(ForbiddenException);
  });
});

describe('PortalService isolation', () => {
  it('every endpoint 403s for staff users and never touches the database', async () => {
    const { service, portal, invoices } = setup();
    const q = { page: 1, pageSize: 20 };
    await expect(service.me(staff)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.projects(staff, q)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.invoiceList(staff, q)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.invoice(staff, 'id')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.files(staff, q)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.approvals(staff, q)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.decideApproval(staff, MILESTONE, { decision: 'approved' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.seoReports(staff, q)).rejects.toBeInstanceOf(ForbiddenException);
    expect(portal.findClient).not.toHaveBeenCalled();
    expect(portal.projectsPage).not.toHaveBeenCalled();
    expect(invoices.findPage).not.toHaveBeenCalled();
    expect(portal.seoReportsPage).not.toHaveBeenCalled();
  });

  it('refuses portal users whose client has portal access disabled', async () => {
    const { service, portal } = setup();
    portal.findClient.mockResolvedValue({ id: CLIENT_A, portalEnabled: false });
    await expect(service.projects(user(), { page: 1, pageSize: 20 })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('scopes projects, files and approvals to the JWT user\'s client', async () => {
    const { service, portal } = setup();
    const q = { page: 1, pageSize: 20 };
    await service.projects(user(), q);
    await service.files(user(), q);
    await service.approvals(user(), q);
    expect(portal.projectsPage).toHaveBeenCalledWith(ORG, CLIENT_A, expect.anything());
    expect(portal.filesPage).toHaveBeenCalledWith(ORG, CLIENT_A, expect.anything());
    expect(portal.approvalsPage).toHaveBeenCalledWith(ORG, CLIENT_A, expect.anything());
  });

  it('invoice list forces clientId and hides draft/void invoices', async () => {
    const { service, invoices } = setup();
    await service.invoiceList(user(), { page: 1, pageSize: 20 });
    expect(invoices.findPage).toHaveBeenCalledWith(ORG, expect.objectContaining({ where: expect.objectContaining({ clientId: CLIENT_A, status: { notIn: ['draft', 'void'] } }) }));
  });

  it('another client\'s invoice looks exactly like a missing one (404)', async () => {
    const { service, invoices } = setup();
    invoices.findFirst.mockResolvedValue(null); // the repo query includes clientId = A, so B's invoice is not found
    await expect(service.invoice(user(), 'dddddddd-dddd-4ddd-8ddd-dddddddddddd')).rejects.toBeInstanceOf(NotFoundException);
    expect(invoices.findFirst).toHaveBeenCalledWith(ORG, { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', clientId: CLIENT_A, status: { notIn: ['draft', 'void'] } });
  });

  it('cannot decide an approval of another client (404, nothing written)', async () => {
    const { service, portal, audit } = setup();
    portal.findApproval.mockResolvedValue(null);
    await expect(service.decideApproval(user({ clientId: CLIENT_B }), MILESTONE, { decision: 'approved' })).rejects.toBeInstanceOf(NotFoundException);
    expect(portal.findApproval).toHaveBeenCalledWith(ORG, CLIENT_B, MILESTONE, expect.anything());
    expect(portal.decide).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('PortalService.decideApproval', () => {
  const row = (approvalStatus: string) => ({
    id: MILESTONE, name: 'UAT sign-off', description: null, projectId: 'p1', approvalStatus, dueDate: null, approvedAt: null,
    createdAt: new Date('2026-10-01'), updatedAt: new Date('2026-10-02'), project: { id: 'p1', name: 'Site', managerId: 'm1', clientId: CLIENT_A },
  });

  it('approves a pending request, audits it and notifies the project manager', async () => {
    const { service, portal, audit, activity, notifications } = setup();
    portal.findApproval.mockResolvedValue(row('pending'));
    portal.decide.mockResolvedValue({ ...row('approved'), approvedAt: new Date() });
    const res = await service.decideApproval(user(), MILESTONE, { decision: 'approved', comment: ' Looks good ' });
    expect(res.status).toBe('approved');
    expect(portal.decide).toHaveBeenCalledWith(ORG, CLIENT_A, MILESTONE, expect.objectContaining({ approvalStatus: 'approved' }), expect.anything());
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'milestone', action: 'milestone.approval_approved' }), expect.anything());
    expect(activity.log).toHaveBeenCalledWith(expect.objectContaining({ description: 'Looks good' }), expect.anything());
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ userId: 'm1' }));
  });

  it('maps "rejected" to changes_requested and back', async () => {
    const { service, portal } = setup();
    portal.findApproval.mockResolvedValue(row('pending'));
    portal.decide.mockResolvedValue(row('changes_requested'));
    const res = await service.decideApproval(user(), MILESTONE, { decision: 'rejected' });
    expect(portal.decide).toHaveBeenCalledWith(ORG, CLIENT_A, MILESTONE, expect.objectContaining({ approvalStatus: 'changes_requested', approvedAt: null }), expect.anything());
    expect(res.status).toBe('rejected');
    expect(toPortalApprovalStatus('changes_requested')).toBe('rejected');
  });

  it('409s when already decided or when a concurrent decision wins the race', async () => {
    const a = setup();
    a.portal.findApproval.mockResolvedValue(row('approved'));
    await expect(a.service.decideApproval(user(), MILESTONE, { decision: 'rejected' })).rejects.toBeInstanceOf(ConflictException);
    const b = setup();
    b.portal.findApproval.mockResolvedValue(row('pending'));
    b.portal.decide.mockResolvedValue(null);
    await expect(b.service.decideApproval(user(), MILESTONE, { decision: 'approved' })).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('PortalService.seoReports', () => {
  it('scopes SEO reports to the JWT user\'s client, never a client passed in the query', async () => {
    const { service, portal } = setup();
    await service.seoReports(user({ clientId: CLIENT_A }), { page: 1, pageSize: 20 });
    expect(portal.seoReportsPage).toHaveBeenCalledWith(ORG, CLIENT_A, expect.anything());
    await service.seoReports(user({ clientId: CLIENT_B }), { page: 1, pageSize: 20 });
    expect(portal.seoReportsPage).toHaveBeenCalledWith(ORG, CLIENT_B, expect.anything());
  });

  it('maps published reports only (the repository already filters drafts out)', async () => {
    const { service, portal } = setup();
    portal.seoReportsPage.mockResolvedValue({
      rows: [{ id: 'r1', period: '2026-10', metrics: { leadsGenerated: 9 }, reportUrl: null, publishedAt: new Date('2026-11-01'), createdAt: new Date('2026-10-28') }],
      total: 1,
    });
    const res = await service.seoReports(user(), { page: 1, pageSize: 20 });
    expect(res.data).toEqual([{ id: 'r1', period: '2026-10', metrics: { leadsGenerated: 9 }, reportUrl: null, publishedAt: '2026-11-01T00:00:00.000Z' }]);
  });
});

describe('PortalService.branding', () => {
  it('requires an organizationSlug', async () => {
    const { service } = setup();
    await expect(service.branding(undefined)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('404s for an unknown slug, and returns the public subset for a known one (no auth required)', async () => {
    const { service, portal } = setup();
    portal.findOrganizationBySlug.mockResolvedValueOnce(null);
    await expect(service.branding('nope')).rejects.toBeInstanceOf(NotFoundException);

    portal.findOrganizationBySlug.mockResolvedValueOnce({ name: 'Logisaar', logoUrl: 'https://x/logo.png', primaryColor: '#111111', portalWelcomeMessage: 'Welcome!' });
    const res = await service.branding('logisaar');
    expect(res).toEqual({ organizationName: 'Logisaar', logoUrl: 'https://x/logo.png', primaryColor: '#111111', portalWelcomeMessage: 'Welcome!' });
    expect(portal.findOrganizationBySlug).toHaveBeenLastCalledWith('logisaar');
  });
});
