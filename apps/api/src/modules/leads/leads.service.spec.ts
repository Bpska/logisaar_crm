import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RequestUser } from '../../common/types/request-user';
import type { ListLeadsQueryDto } from './dto/list-leads-query.dto';
import type { LeadRow } from './leads.repository';
import { buildLeadFilters, LeadsService } from './leads.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const ACTOR: RequestUser = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  organizationId: ORG,
  organizationSlug: 'acme',
  email: 'actor@acme.test',
  name: 'Actor One',
  avatarUrl: null,
  roleId: 'r1',
  roleName: 'admin',
  isPortalUser: false,
  clientId: null,
  permissions: ['leads:read', 'leads:write', 'leads:delete', 'clients:write'],
};
const OWNER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function leadRow(overrides: Partial<LeadRow> = {}): LeadRow {
  const now = new Date('2026-11-01T10:00:00Z');
  return {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    organizationId: ORG,
    ownerId: null,
    owner: null,
    name: 'Sandeep Rath',
    email: 'sandeep@rath.in',
    phone: '+919861100101',
    whatsappNumber: null,
    companyName: 'Rath Constructions',
    designation: null,
    website: null,
    industry: 'Real Estate',
    city: 'Bhubaneswar',
    state: 'Odisha',
    source: 'website',
    serviceInterest: ['website'],
    status: 'new',
    score: 40,
    estimatedValue: new Prisma.Decimal('180000'),
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    utmTerm: null,
    utmContent: null,
    lostReason: null,
    nextFollowUpAt: null,
    lastContactedAt: null,
    convertedAt: null,
    convertedClientId: null,
    optedOutAt: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    ...overrides,
  };
}

function setup() {
  const tx = {};
  const leads = {
    findPage: jest.fn(),
    findOneOrFail: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
  };
  const activities = { create: jest.fn().mockResolvedValue({}), findPage: jest.fn() };
  const users = { isAssignableStaff: jest.fn().mockResolvedValue(true) };
  const clients = { create: jest.fn() };
  const companies = { findOrCreateByName: jest.fn() };
  const contacts = { create: jest.fn() };
  const deals = { create: jest.fn(), resolvePipelineStage: jest.fn() };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const activityLog = { log: jest.fn().mockResolvedValue(undefined) };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const assignment = { resolveOwner: jest.fn().mockResolvedValue(null) };
  const scoring = { recalculate: jest.fn((_org: string, lead: LeadRow) => Promise.resolve({ lead, breakdown: { score: lead.score, source: 0, budget: 0, engagement: 0, profile: 0 } })) };
  const service = new LeadsService(
    leads as never,
    activities as never,
    users as never,
    clients as never,
    companies as never,
    contacts as never,
    deals as never,
    audit as never,
    activityLog as never,
    notifications as never,
    transactions as never,
    assignment as never,
    scoring as never,
  );
  return { service, tx, leads, activities, users, clients, companies, contacts, deals, audit, activityLog, notifications, assignment, scoring };
}

describe('buildLeadFilters', () => {
  it('returns an empty filter when nothing is set', () => {
    expect(buildLeadFilters({ page: 1, pageSize: 20 } as ListLeadsQueryDto)).toEqual({});
  });

  it('combines search, enums, ranges and unassigned owner', () => {
    const from = new Date('2026-01-01');
    const where = buildLeadFilters({
      page: 1,
      pageSize: 20,
      q: 'rath',
      status: ['new', 'qualified'],
      source: ['website'],
      ownerId: 'unassigned',
      serviceInterest: ['seo'],
      scoreMin: 50,
      createdFrom: from,
    } as ListLeadsQueryDto);
    expect(where).toEqual({
      AND: [
        {
          OR: [
            { name: { contains: 'rath', mode: 'insensitive' } },
            { email: { contains: 'rath', mode: 'insensitive' } },
            { companyName: { contains: 'rath', mode: 'insensitive' } },
            { phone: { contains: 'rath', mode: 'insensitive' } },
          ],
        },
        { status: { in: ['new', 'qualified'] } },
        { source: { in: ['website'] } },
        { ownerId: null },
        { serviceInterest: { hasSome: ['seo'] } },
        { score: { gte: 50 } },
        { createdAt: { gte: from } },
      ],
    });
  });
});

describe('LeadsService', () => {
  it('list: scopes by org, applies sort allow-list and paginates', async () => {
    const { service, leads } = setup();
    leads.findPage.mockResolvedValue({ rows: [leadRow()], total: 41 });
    const res = await service.list(ACTOR, { page: 2, pageSize: 20, sort: '-score,name' } as ListLeadsQueryDto);
    expect(leads.findPage).toHaveBeenCalledWith(ORG, {
      where: {},
      skip: 20,
      take: 20,
      orderBy: [{ score: 'desc' }, { name: 'asc' }, { id: 'asc' }],
    });
    expect(res.meta).toEqual({ page: 2, pageSize: 20, total: 41, totalPages: 3 });
    expect(res.data[0]?.estimatedValue).toBe('180000.00');
  });

  it('list: rejects sorting by a field outside the allow-list', async () => {
    const { service } = setup();
    await expect(service.list(ACTOR, { page: 1, pageSize: 20, sort: 'passwordHash' } as ListLeadsQueryDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('create: writes lead + activity + audit in one transaction and notifies the owner', async () => {
    const { service, tx, leads, activities, audit, notifications } = setup();
    const created = leadRow({ ownerId: OWNER_ID });
    leads.create.mockResolvedValue(created);
    const dto = await service.create(ACTOR, { name: 'Sandeep Rath', ownerId: OWNER_ID, estimatedValue: '1500.50' });
    expect(leads.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ name: 'Sandeep Rath', estimatedValue: new Prisma.Decimal('1500.50') }),
      tx,
    );
    expect(activities.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ type: 'note', title: 'Lead created' }), tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'create', entityType: 'lead' }), tx);
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ userId: OWNER_ID, type: 'lead_assigned' }));
    expect(dto.id).toBe(created.id);
  });

  it('create: rejects an owner who is not active staff of the org', async () => {
    const { service, users, leads } = setup();
    users.isAssignableStaff.mockResolvedValue(false);
    await expect(service.create(ACTOR, { name: 'X', ownerId: OWNER_ID })).rejects.toBeInstanceOf(BadRequestException);
    expect(leads.create).not.toHaveBeenCalled();
  });

  it('changeStatus: requires lostReason when marking lost', async () => {
    const { service, leads } = setup();
    leads.findOneOrFail.mockResolvedValue(leadRow());
    await expect(service.changeStatus(ACTOR, 'id', { status: 'lost' })).rejects.toBeInstanceOf(BadRequestException);
    expect(leads.update).not.toHaveBeenCalled();
  });

  it('changeStatus: records a status_change activity and an audit diff', async () => {
    const { service, tx, leads, activities, audit } = setup();
    const before = leadRow({ status: 'new' });
    const after = leadRow({ status: 'qualified' });
    leads.findOneOrFail.mockResolvedValue(before);
    leads.update.mockResolvedValue(after);
    const dto = await service.changeStatus(ACTOR, before.id, { status: 'qualified' });
    expect(dto.status).toBe('qualified');
    expect(activities.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ type: 'status_change', metadata: { from: 'new', to: 'qualified' } }),
      tx,
    );
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'update', before, after }), tx);
  });

  it('convert: creates company, client, contact and deal, then marks the lead won', async () => {
    const { service, tx, leads, companies, clients, contacts, deals, audit } = setup();
    const lead = leadRow({ ownerId: OWNER_ID });
    leads.findOneOrFail.mockResolvedValue(lead);
    companies.findOrCreateByName.mockResolvedValue({ id: 'co1', name: 'Rath Constructions' });
    const clientRow = {
      ...lead,
      id: 'cl1',
      companyId: 'co1',
      company: { id: 'co1', name: 'Rath Constructions' },
      accountManagerId: OWNER_ID,
      accountManager: null,
      name: 'Rath Constructions',
      status: 'onboarding',
      onboardingStage: 'not_started',
      healthScore: 70,
      contractStart: null,
      contractEnd: null,
      gstin: null,
      pan: null,
      stateCode: null,
      placeOfSupply: null,
      billingAddress: null,
      country: 'India',
      pincode: null,
      portalEnabled: false,
      churnedAt: null,
    };
    clients.create.mockResolvedValue(clientRow);
    contacts.create.mockResolvedValue({ id: 'ct1' });
    deals.resolvePipelineStage.mockResolvedValue({ pipelineId: 'p1', stageId: 's1', probability: 10 });
    deals.create.mockResolvedValue({ id: 'd1' });
    leads.update.mockResolvedValue(leadRow({ status: 'won', convertedClientId: 'cl1', convertedAt: new Date() }));

    const res = await service.convert(ACTOR, lead.id, { createDeal: true });

    expect(companies.findOrCreateByName).toHaveBeenCalledWith(ORG, expect.objectContaining({ name: 'Rath Constructions' }), tx);
    expect(clients.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ companyId: 'co1', accountManagerId: OWNER_ID, status: 'onboarding' }),
      tx,
    );
    expect(contacts.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ firstName: 'Sandeep', lastName: 'Rath', clientId: 'cl1', isPrimary: true }),
      tx,
    );
    expect(deals.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ pipelineId: 'p1', stageId: 's1', valueInr: lead.estimatedValue, clientId: 'cl1' }),
      tx,
    );
    expect(leads.update).toHaveBeenCalledWith(ORG, lead.id, expect.objectContaining({ status: 'won', convertedClientId: 'cl1' }), tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'convert' }), tx);
    expect(res).toMatchObject({ contactId: 'ct1', dealId: 'd1', company: { id: 'co1' }, lead: { status: 'won' } });
  });

  it('convert: refuses an already converted lead', async () => {
    const { service, leads, clients } = setup();
    leads.findOneOrFail.mockResolvedValue(leadRow({ convertedClientId: 'cl-existing' }));
    await expect(service.convert(ACTOR, 'id', {})).rejects.toBeInstanceOf(ConflictException);
    expect(clients.create).not.toHaveBeenCalled();
  });

  it('remove: soft-deletes and audits', async () => {
    const { service, tx, leads, audit } = setup();
    leads.findOneOrFail.mockResolvedValue(leadRow());
    await service.remove(ACTOR, 'id');
    expect(leads.softDelete).toHaveBeenCalledWith(ORG, 'id', tx);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'delete' }), tx);
  });
});
