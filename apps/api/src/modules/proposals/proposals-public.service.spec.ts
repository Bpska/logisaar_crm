import { ConflictException, GoneException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ProposalRow } from './proposals.repository';
import { PROPOSAL_ACCEPTED_EVENT, ProposalsPublicService, statusAfterView } from './proposals-public.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const PROPOSAL_ID = '22222222-2222-4222-8222-222222222222';
const DEAL_ID = '33333333-3333-4333-8333-333333333333';
const CLIENT_ID = '44444444-4444-4444-8444-444444444444';
const OWNER_ID = '55555555-5555-4555-8555-555555555555';
const SERVICE_ID = '66666666-6666-4666-8666-666666666666';
const D = (v: string | number) => new Prisma.Decimal(v);

function proposalRow(overrides: Partial<ProposalRow> = {}): ProposalRow {
  const now = new Date('2026-11-01T10:00:00Z');
  return {
    id: PROPOSAL_ID,
    organizationId: ORG,
    number: 'PRO-2026-0042',
    title: 'Website + SEO',
    dealId: DEAL_ID,
    leadId: null,
    clientId: CLIENT_ID,
    createdById: OWNER_ID,
    status: 'sent',
    currency: 'INR',
    subtotal: D('100000'),
    discountTotal: D('0'),
    taxTotal: D('18000'),
    total: D('118000'),
    validUntil: new Date('2099-01-01T00:00:00Z'),
    sentAt: now,
    viewedAt: null,
    acceptedAt: null,
    rejectedAt: null,
    introduction: null,
    terms: 'Net 15',
    notes: 'internal',
    publicToken: 'tok_abc',
    placeOfSupply: null,
    isInterState: false,
    cgstTotal: D('9000'),
    sgstTotal: D('9000'),
    igstTotal: D('0'),
    shareViewCount: 0,
    acceptedByName: null,
    acceptedByEmail: null,
    acceptedIp: null,
    acceptedUserAgent: null,
    rejectionReason: null,
    pdfStorageKey: null,
    acceptedProjectId: null,
    acceptedInvoiceId: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    items: [
      {
        id: '77777777-7777-4777-8777-777777777777',
        organizationId: ORG,
        proposalId: PROPOSAL_ID,
        serviceId: SERVICE_ID,
        servicePackageId: null,
        unit: 'project',
        hsnSac: '998314',
        description: 'Website build',
        billingType: 'one_time',
        quantity: D('1'),
        unitPrice: D('100000'),
        discount: D('0'),
        taxRate: D('18'),
        amount: D('100000'),
        position: 0,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    createdBy: null,
    client: { id: CLIENT_ID, name: 'Kalinga Hospitals', email: null, gstin: null, stateCode: '21', placeOfSupply: null, billingAddress: null },
    lead: null,
    deal: { id: DEAL_ID, title: 'Website deal', clientId: CLIENT_ID, ownerId: OWNER_ID, pipelineId: 'pipe', serviceType: 'website', status: 'open' },
    ...overrides,
  } as ProposalRow;
}

const ORG_ROW = { id: ORG, name: 'Logisaar', legalName: 'Logisaar Technology', gstin: '21AAAAA0000A1Z5', stateCode: '21', addressLine1: null, addressLine2: null, city: 'Bhubaneswar', state: 'Odisha', pincode: null, email: null, phone: null, logoUrl: null };

function setup(row = proposalRow()) {
  const tx = {};
  let current = row;
  const proposals = {
    findByShareToken: jest.fn(async () => current),
    findOneOrFail: jest.fn(async () => current),
    lock: jest.fn(async () => undefined),
    recordView: jest.fn(async () => undefined),
    update: jest.fn(async (_org: string, _id: string, data: Record<string, unknown>) => {
      current = { ...current, ...data } as ProposalRow;
      return current;
    }),
  };
  const template = {
    id: 'tmpl',
    serviceId: SERVICE_ID,
    description: 'Website delivery',
    durationDays: 30,
    milestones: [{ name: 'Design', offsetDays: 7 }],
    templateTasks: [{ title: 'Wireframes', description: null, priority: 'high', estimateHours: D('8'), dueOffsetDays: 5, milestoneName: 'Design', checklist: [], labels: [] }],
  };
  const acceptance = {
    findTemplate: jest.fn(async () => template),
    serviceIdOfType: jest.fn(async () => null),
    createClient: jest.fn(async () => ({ id: 'new-client' })),
    markLeadConverted: jest.fn(async () => undefined),
    createProject: jest.fn(async () => ({ id: 'project-1' })),
    addProjectMember: jest.fn(async () => undefined),
    createMilestone: jest.fn(async () => ({ id: 'ms-1' })),
    createTasks: jest.fn(async () => 1),
    recipients: jest.fn(() => [OWNER_ID]),
  };
  const deals = {
    findOne: jest.fn(async () => ({ id: DEAL_ID, pipelineId: 'pipe', stageId: 'stage-prop', status: 'open', clientId: CLIENT_ID, wonAt: null })),
    findWonStage: jest.fn(async () => ({ id: 'stage-won' })),
    nextPosition: jest.fn(async () => 1000),
    update: jest.fn(async (_o: string, id: string, data: object) => ({ id, ...data })),
  };
  const users = { isAssignableStaff: jest.fn(async () => true) };
  const orgs = { findOrFail: jest.fn(async () => ORG_ROW) };
  const invoices = { insert: jest.fn(async () => ({ id: 'invoice-1', total: D('118000') })) };
  const progress = { recalculate: jest.fn(async () => 0) };
  const notifications = { create: jest.fn(async () => ({})) };
  const storage = { put: jest.fn(async () => undefined) };
  const audit = { record: jest.fn(async () => undefined) };
  const activity = { log: jest.fn(async () => undefined) };
  const txService = { run: jest.fn((fn: (db: unknown) => unknown) => fn(tx)) };
  const events = { emit: jest.fn() };
  const service = new ProposalsPublicService(
    proposals as never,
    acceptance as never,
    deals as never,
    users as never,
    orgs as never,
    invoices as never,
    progress as never,
    notifications as never,
    storage as never,
    audit as never,
    activity as never,
    txService as never,
    events as never,
  );
  return { service, proposals, acceptance, deals, invoices, progress, events, audit, storage, tx, current: () => current };
}

const viewer = { ip: '203.0.113.7', userAgent: 'jest' };

describe('statusAfterView', () => {
  const now = new Date('2026-11-03T00:00:00Z');
  it('sent -> viewed on the first view; viewed stays viewed', () => {
    expect(statusAfterView({ status: 'sent', validUntil: null }, now)).toBe('viewed');
    expect(statusAfterView({ status: 'viewed', validUntil: null }, now)).toBe('viewed');
  });
  it('open proposals past validUntil become expired; closed ones are untouched', () => {
    const past = new Date('2026-11-01T00:00:00Z');
    expect(statusAfterView({ status: 'sent', validUntil: past }, now)).toBe('expired');
    expect(statusAfterView({ status: 'viewed', validUntil: past }, now)).toBe('expired');
    expect(statusAfterView({ status: 'accepted', validUntil: past }, now)).toBe('accepted');
  });
});

describe('ProposalsPublicService.view', () => {
  it('records the view (ip + user agent) and moves sent -> viewed', async () => {
    const { service, proposals } = setup();
    const dto = await service.view('tok_abc', viewer);
    expect(proposals.recordView).toHaveBeenCalledWith(ORG, PROPOSAL_ID, { ip: '203.0.113.7', userAgent: 'jest' }, {});
    expect(proposals.update).toHaveBeenCalledWith(ORG, PROPOSAL_ID, expect.objectContaining({ status: 'viewed', viewedAt: expect.any(Date) }), {});
    expect(dto.status).toBe('viewed');
    expect(dto.canRespond).toBe(true);
    expect(dto).not.toHaveProperty('notes');
  });

  it('counts repeat views without changing the status', async () => {
    const { service, proposals } = setup(proposalRow({ status: 'viewed' }));
    await service.view('tok_abc', viewer);
    expect(proposals.recordView).toHaveBeenCalledTimes(1);
    expect(proposals.update).not.toHaveBeenCalled();
  });

  it('404s for drafts and unknown tokens', async () => {
    await expect(setup(proposalRow({ status: 'draft' })).service.view('tok_abc', viewer)).rejects.toBeInstanceOf(NotFoundException);
    const s = setup();
    s.proposals.findByShareToken.mockResolvedValueOnce(null as never);
    await expect(s.service.view('nope', viewer)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ProposalsPublicService.accept', () => {
  it('in one transaction: creates the project (from template) + first invoice, marks the deal won and the proposal accepted', async () => {
    const s = setup();
    const res = await s.service.accept('tok_abc', { name: 'Dr. Mishra', email: 'Mishra@Kalinga.in' }, viewer);

    expect(res).toMatchObject({ projectId: 'project-1', invoiceId: 'invoice-1', dealId: DEAL_ID });
    expect(res.proposal.status).toBe('accepted');
    expect(res.proposal.acceptedByName).toBe('Dr. Mishra');
    expect(s.proposals.lock).toHaveBeenCalledWith(ORG, PROPOSAL_ID, s.tx);

    // project from the template matching the line's service
    expect(s.acceptance.findTemplate).toHaveBeenCalledWith(ORG, [SERVICE_ID], 'website', s.tx);
    expect(s.acceptance.createProject).toHaveBeenCalledWith(ORG, expect.objectContaining({ clientId: CLIENT_ID, templateId: 'tmpl', serviceId: SERVICE_ID, managerId: OWNER_ID, name: 'Website + SEO' }), s.tx);
    expect(s.acceptance.createMilestone).toHaveBeenCalledTimes(1);
    expect(s.acceptance.createTasks).toHaveBeenCalledWith(ORG, 'project-1', [expect.objectContaining({ title: 'Wireframes', milestoneId: 'ms-1' })], s.tx);

    // first invoice from the proposal lines, tied to the project, same transaction
    expect(s.invoices.insert).toHaveBeenCalledWith(
      ORG,
      OWNER_ID,
      expect.objectContaining({ clientId: CLIENT_ID, projectId: 'project-1', placeOfSupply: '21', items: [expect.objectContaining({ description: 'Website build', unitPrice: '100000.00', taxRate: '18.00', hsnSac: '998314' })] }),
      s.tx,
    );

    // deal -> won stage
    expect(s.deals.update).toHaveBeenCalledWith(ORG, DEAL_ID, expect.objectContaining({ status: 'won', probability: 100, stageId: 'stage-won' }), s.tx);

    // proposal e-sign fields
    expect(s.proposals.update).toHaveBeenCalledWith(
      ORG,
      PROPOSAL_ID,
      expect.objectContaining({ status: 'accepted', acceptedByName: 'Dr. Mishra', acceptedByEmail: 'mishra@kalinga.in', acceptedIp: '203.0.113.7', acceptedProjectId: 'project-1', acceptedInvoiceId: 'invoice-1' }),
      s.tx,
    );
    expect(s.events.emit).toHaveBeenCalledWith(PROPOSAL_ACCEPTED_EVENT, expect.objectContaining({ proposalId: PROPOSAL_ID, projectId: 'project-1', invoiceId: 'invoice-1', dealId: DEAL_ID }));
    expect(s.storage.put).toHaveBeenCalledWith(expect.stringContaining('PRO-2026-0042-accepted.pdf'), expect.any(Buffer), 'application/pdf');
  });

  it('creates a client from the lead when the proposal has none, and a blank project without a template', async () => {
    const s = setup(
      proposalRow({
        clientId: null,
        client: null,
        dealId: null,
        deal: null,
        leadId: 'lead-1',
        lead: { id: 'lead-1', name: 'Asha', email: 'asha@agro.in', phone: null, companyName: 'Odisha Agro', convertedClientId: null },
      }),
    );
    s.acceptance.findTemplate.mockResolvedValueOnce(null as never);
    const res = await s.service.accept('tok_abc', { name: 'Asha', email: 'asha@agro.in' }, viewer);
    expect(s.acceptance.createClient).toHaveBeenCalledWith(ORG, expect.objectContaining({ name: 'Odisha Agro', email: 'asha@agro.in' }), s.tx);
    expect(s.acceptance.markLeadConverted).toHaveBeenCalledWith(ORG, 'lead-1', 'new-client', s.tx);
    expect(s.acceptance.createProject).toHaveBeenCalledWith(ORG, expect.objectContaining({ clientId: 'new-client', templateId: null }), s.tx);
    expect(s.acceptance.createTasks).not.toHaveBeenCalled();
    expect(s.deals.update).not.toHaveBeenCalled();
    expect(res.dealId).toBeNull();
  });

  it('refuses already accepted and expired proposals (nothing is created)', async () => {
    const accepted = setup(proposalRow({ status: 'accepted' }));
    await expect(accepted.service.accept('tok_abc', { name: 'X Y', email: 'x@y.in' }, viewer)).rejects.toBeInstanceOf(ConflictException);
    const expired = setup(proposalRow({ validUntil: new Date('2020-01-01T00:00:00Z') }));
    await expect(expired.service.accept('tok_abc', { name: 'X Y', email: 'x@y.in' }, viewer)).rejects.toBeInstanceOf(GoneException);
    expect(expired.invoices.insert).not.toHaveBeenCalled();
    expect(expired.acceptance.createProject).not.toHaveBeenCalled();
  });
});

describe('ProposalsPublicService.reject', () => {
  it('stores the reason and moves to rejected', async () => {
    const s = setup(proposalRow({ status: 'viewed' }));
    const dto = await s.service.reject('tok_abc', { reason: 'Please split the SEO retainer' });
    expect(s.proposals.update).toHaveBeenCalledWith(ORG, PROPOSAL_ID, expect.objectContaining({ status: 'rejected', rejectionReason: 'Please split the SEO retainer' }), s.tx);
    expect(dto.status).toBe('rejected');
    expect(dto.canRespond).toBe(false);
  });
});
