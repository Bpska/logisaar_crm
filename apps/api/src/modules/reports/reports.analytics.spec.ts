import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RequestUser } from '../../common/types/request-user';
import { buildDealFunnel, workingDaysBetween } from './reports.analytics';
import { ReportsService } from './reports.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const USER: RequestUser = {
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
  permissions: ['reports:read'],
};
const d = (v: string | number) => new Prisma.Decimal(v);
const NOW = new Date('2026-11-15T09:00:00Z');
const at = (iso: string) => new Date(iso);
const ref = (id: string, name: string) => ({ id, name, email: `${id}@acme.test`, avatarUrl: null });

/** A mocked ReportsRepository: every method resolves empty unless a test overrides it. */
function setup(overrides: Record<string, unknown> = {}) {
  const reports: Record<string, jest.Mock> = {
    orgTimezone: jest.fn().mockResolvedValue('Asia/Kolkata'),
    funnelStatusCounts: jest.fn().mockResolvedValue([]),
    lostLeadStatusHistory: jest.fn().mockResolvedValue([]),
    funnelPipelines: jest.fn().mockResolvedValue([]),
    dealsForFunnel: jest.fn().mockResolvedValue([]),
    leadsForSourceRoi: jest.fn().mockResolvedValue([]),
    wonDealValueByLead: jest.fn().mockResolvedValue(new Map()),
    invoicedByClient: jest.fn().mockResolvedValue(new Map()),
    invoiceItemRevenueByService: jest.fn().mockResolvedValue([]),
    servicesByIds: jest.fn().mockResolvedValue([]),
    wonDealsByServiceType: jest.fn().mockResolvedValue([]),
    completedTasksByAssignee: jest.fn().mockResolvedValue([]),
    openTasksByAssigneeAndStatus: jest.fn().mockResolvedValue([]),
    overdueTasksByAssignee: jest.fn().mockResolvedValue([]),
    timeByUser: jest.fn().mockResolvedValue([]),
    openTaskEstimatesByAssignee: jest.fn().mockResolvedValue([]),
    activeProjectCountsByMember: jest.fn().mockResolvedValue([]),
    staffUsersByIds: jest.fn().mockResolvedValue([]),
    projectsForProfitability: jest.fn().mockResolvedValue([]),
    invoicedByProject: jest.fn().mockResolvedValue(new Map()),
    timeByProjectAndRate: jest.fn().mockResolvedValue([]),
    taskCountsByProjectAndStatus: jest.fn().mockResolvedValue([]),
    clientsForLifetime: jest.fn().mockResolvedValue([]),
    wonDealsByClient: jest.fn().mockResolvedValue(new Map()),
    conversationsForSla: jest.fn().mockResolvedValue([]),
    messagesForSla: jest.fn().mockResolvedValue([]),
  };
  for (const [k, v] of Object.entries(overrides)) reports[k] = jest.fn().mockResolvedValue(v);
  const service = new ReportsService(reports as never, {} as never);
  return { service, reports };
}

const PIPELINE = {
  id: 'pl1',
  name: 'Sales',
  isDefault: true,
  createdAt: at('2026-01-01T00:00:00Z'),
  stages: [
    { id: 'sL', name: 'Lost', position: 3, isWon: false, isLost: true },
    { id: 's1', name: 'Proposal', position: 1, isWon: false, isLost: false },
    { id: 's0', name: 'New', position: 0, isWon: false, isLost: false },
    { id: 'sW', name: 'Won', position: 2, isWon: true, isLost: false },
  ],
};

describe('ReportsService.salesFunnel', () => {
  it('builds the cumulative lead funnel and the per-stage deal funnel', async () => {
    const { service, reports } = setup({
      funnelStatusCounts: [
        { status: 'new', count: 2 },
        { status: 'contacted', count: 1 },
        { status: 'qualified', count: 1 },
        { status: 'won', count: 2 },
        { status: 'lost', count: 2 },
      ],
      // L1 got to `qualified` before being lost; the other lost lead has no history (=> `new`).
      lostLeadStatusHistory: [
        { leadId: 'L1', metadata: { from: 'new', to: 'qualified' } },
        { leadId: 'L1', metadata: { from: 'qualified', to: 'lost' } },
      ],
      funnelPipelines: [PIPELINE],
      dealsForFunnel: [
        { pipelineId: 'pl1', stageId: 's0', status: 'open', count: 2, value: d(100000) },
        { pipelineId: 'pl1', stageId: 's1', status: 'open', count: 1, value: d(50000) },
        { pipelineId: 'pl1', stageId: 'sW', status: 'won', count: 1, value: d(200000) },
        { pipelineId: 'pl1', stageId: 'sL', status: 'lost', count: 1, value: d(30000) },
        { pipelineId: 'pl1', stageId: 's1', status: 'lost', count: 1, value: d(40000) },
      ],
    });
    const query = { from: at('2026-08-01T00:00:00Z'), to: at('2026-11-01T00:00:00Z'), source: 'website' as const, ownerId: USER.id };
    const res = await service.salesFunnel(USER, query, NOW);

    expect(res.range).toEqual({ from: '2026-08-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' });
    expect(res.totals).toEqual({ created: 8, won: 2, lost: 2, open: 4, overallConversionPercent: 25 });
    const byStage = Object.fromEntries(res.stages.map((s) => [s.stage, s]));
    expect(byStage.new).toMatchObject({ reached: 8, current: 2, lostAtStage: 1, conversionFromPreviousPercent: 100, dropOff: 0 });
    expect(byStage.contacted).toMatchObject({ reached: 5, current: 1, conversionFromPreviousPercent: 62.5, dropOff: 3 });
    expect(byStage.qualified).toMatchObject({ reached: 4, lostAtStage: 1, conversionFromPreviousPercent: 80, conversionFromStartPercent: 50 });
    expect(byStage.proposal_sent).toMatchObject({ reached: 2, conversionFromPreviousPercent: 50 });
    expect(byStage.won).toMatchObject({ reached: 2, current: 2, conversionFromPreviousPercent: 100 });

    expect(res.deals.totals).toEqual({ created: 6, open: 3, won: 1, lost: 2, winRatePercent: 33.3, createdValueInr: '420000.00', wonValueInr: '200000.00' });
    const stages = res.deals.pipelines[0]?.stages ?? [];
    // Lost stage is excluded; stages are ordered by position.
    expect(stages.map((s) => s.name)).toEqual(['New', 'Proposal', 'Won']);
    expect(stages[0]).toMatchObject({ reached: 6, current: 2, currentValueInr: '100000.00', conversionFromPreviousPercent: 100 });
    // Proposal: 1 open + 1 won (passed through) + 1 lost while in Proposal.
    expect(stages[1]).toMatchObject({ reached: 3, current: 1, currentValueInr: '50000.00', conversionFromPreviousPercent: 50 });
    expect(stages[2]).toMatchObject({ reached: 1, current: 1, isWon: true, conversionFromPreviousPercent: 33.3 });

    const filters = { source: 'website', ownerId: USER.id };
    expect(reports.funnelStatusCounts).toHaveBeenCalledWith(ORG, { from: query.from, to: query.to }, filters);
    expect(reports.dealsForFunnel).toHaveBeenCalledWith(ORG, { from: query.from, to: query.to }, filters);
  });

  it('rejects an inverted range before querying', async () => {
    const { service, reports } = setup();
    await expect(service.salesFunnel(USER, { from: at('2026-11-02T00:00:00Z'), to: at('2026-11-01T00:00:00Z') }, NOW)).rejects.toBeInstanceOf(BadRequestException);
    expect(reports.funnelStatusCounts).not.toHaveBeenCalled();
  });
});

describe('buildDealFunnel', () => {
  it('orders the default pipeline first and copes with no deals', () => {
    const other = { ...PIPELINE, id: 'pl0', name: 'Partners', isDefault: false, createdAt: at('2025-01-01T00:00:00Z') };
    const res = buildDealFunnel([other, PIPELINE], []);
    expect(res.pipelines.map((p) => p.name)).toEqual(['Sales', 'Partners']);
    expect(res.totals).toEqual({ created: 0, open: 0, won: 0, lost: 0, winRatePercent: 0, createdValueInr: '0.00', wonValueInr: '0.00' });
    expect(res.pipelines[0]?.stages[0]).toMatchObject({ reached: 0, conversionFromPreviousPercent: 0 });
  });
});

describe('ReportsService.leadSourceRoi', () => {
  it('attributes won deals, invoiced and collected revenue to the lead source', async () => {
    const { service, reports } = setup({
      leadsForSourceRoi: [
        { id: 'L1', source: 'website', status: 'won', convertedClientId: 'C1' },
        { id: 'L2', source: 'website', status: 'lost', convertedClientId: null },
        { id: 'L3', source: 'website', status: 'new', convertedClientId: null },
        { id: 'L4', source: 'referral', status: 'won', convertedClientId: 'C2' },
      ],
      wonDealValueByLead: new Map([['L1', d(100000)], ['L4', d(50000)]]),
      invoicedByClient: new Map([
        ['C1', { invoiced: d(80000), gross: d(94400), collected: d(47200), count: 1 }],
        ['C2', { invoiced: d(120000), gross: d(141600), collected: d(141600), count: 2 }],
      ]),
    });
    const res = await service.leadSourceRoi(USER, {}, NOW);

    expect(reports.invoicedByClient).toHaveBeenCalledWith(ORG, ['C1', 'C2']);
    expect(res.totals).toEqual({
      leads: 4,
      convertedToClient: 2,
      conversionRatePercent: 50,
      wonDealValueInr: '150000.00',
      invoicedRevenueInr: '200000.00',
      collectedRevenueInr: '188800.00',
    });
    expect(res.sources.map((s) => s.source)).toEqual(['referral', 'website']); // by invoiced revenue
    expect(res.sources[1]).toEqual({
      source: 'website',
      leads: 3,
      convertedToClient: 1,
      won: 1,
      lost: 1,
      conversionRatePercent: 33.3,
      winRatePercent: 50,
      wonDealValueInr: '100000.00',
      invoicedRevenueInr: '80000.00',
      collectedRevenueInr: '47200.00',
      revenuePerLeadInr: '26666.67',
    });
    // Default window is 90 days ending now.
    expect(res.range).toEqual({ from: '2026-08-17T09:00:00.000Z', to: NOW.toISOString() });
  });
});

describe('ReportsService.revenueByService', () => {
  it('groups invoice revenue by service / type and won deals by service type', async () => {
    const { service, reports } = setup({
      invoiceItemRevenueByService: [
        { serviceId: null, revenue: d(40000), gross: d(47200), lineItems: 1 },
        { serviceId: 'S1', revenue: d(60000), gross: d(70800), lineItems: 2 },
      ],
      servicesByIds: [{ id: 'S1', name: 'Website build', type: 'website' }],
      wonDealsByServiceType: [
        { serviceType: 'seo', count: 1, value: d(100000) },
        { serviceType: 'website', count: 2, value: d(300000) },
        { serviceType: null, count: 1, value: d(0) },
      ],
    });
    const res = await service.revenueByService(USER, {}, NOW);

    expect(reports.servicesByIds).toHaveBeenCalledWith(ORG, ['S1']);
    expect(res.totals).toEqual({ revenueInr: '100000.00', grossInr: '118000.00', lineItems: 3 });
    expect(res.byService[0]).toEqual({ serviceId: 'S1', name: 'Website build', type: 'website', revenueInr: '60000.00', grossInr: '70800.00', lineItems: 2, sharePercent: 60 });
    expect(res.byService[1]).toMatchObject({ serviceId: null, name: 'Unassigned', sharePercent: 40 });
    expect(res.byType).toEqual([
      { type: 'website', revenueInr: '60000.00', sharePercent: 60 },
      { type: 'unassigned', revenueInr: '40000.00', sharePercent: 40 },
    ]);
    expect(res.wonDealsByServiceType).toEqual([
      { type: 'website', deals: 2, valueInr: '300000.00', sharePercent: 75 },
      { type: 'seo', deals: 1, valueInr: '100000.00', sharePercent: 25 },
      { type: 'unassigned', deals: 1, valueInr: '0.00', sharePercent: 0 },
    ]);
  });
});

describe('ReportsService.utilization', () => {
  const U1 = ref('u1', 'Asha Rao');
  const U2 = ref('u2', 'Bikash Das');
  const base = {
    completedTasksByAssignee: [
      { assigneeId: 'u1', dueDate: at('2026-11-05T00:00:00Z'), completedAt: at('2026-11-04T12:00:00Z') }, // on time
      { assigneeId: 'u1', dueDate: at('2026-11-05T00:00:00Z'), completedAt: at('2026-11-06T12:00:00Z') }, // late
      { assigneeId: 'u1', dueDate: null, completedAt: at('2026-11-07T12:00:00Z') }, // no due date
    ],
    openTasksByAssigneeAndStatus: [
      { assigneeId: 'u1', status: 'in_progress', count: 2 },
      { assigneeId: 'u1', status: 'todo', count: 1 },
      { assigneeId: 'u2', status: 'blocked', count: 1 },
    ],
    overdueTasksByAssignee: [{ assigneeId: 'u1', count: 1 }],
    timeByUser: [
      { userId: 'u1', billable: true, minutes: 1800 },
      { userId: 'u1', billable: false, minutes: 600 },
      { userId: 'u2', billable: true, minutes: 480 },
    ],
    openTaskEstimatesByAssignee: [{ assigneeId: 'u1', hours: 12.5 }],
    activeProjectCountsByMember: [{ userId: 'u1', count: 2 }, { userId: 'u2', count: 1 }, { userId: 'portal', count: 1 }],
    staffUsersByIds: [U1, U2],
  };
  // Mon 2 Nov .. Sun 15 Nov 2026 = 10 working days.
  const range = { from: at('2026-11-02T00:00:00Z'), to: at('2026-11-15T23:00:00Z') };

  it('computes throughput, on-time rate and logged time vs capacity per member', async () => {
    const { service, reports } = setup(base);
    const res = await service.utilization(USER, range, NOW);

    expect(res.capacity).toEqual({ hoursPerWeek: 40, workingDays: 10, minutesPerMember: 4800 });
    const u1 = res.members.find((m) => m.user.id === 'u1');
    expect(u1).toMatchObject({
      completed: 3,
      inProgress: 2,
      todo: 1,
      blocked: 0,
      open: 3,
      overdue: 1,
      completionRatePercent: 50,
      completedOnTime: 1,
      completedLate: 1,
      onTimePercent: 50,
      activeProjects: 2,
      openEstimateHours: 12.5,
      loggedMinutes: 2400,
      billableMinutes: 1800,
      billablePercent: 75,
      capacityMinutes: 4800,
      utilizationPercent: 50,
    });
    expect(res.members.find((m) => m.user.id === 'u2')).toMatchObject({ blocked: 1, activeProjects: 1, loggedMinutes: 480, utilizationPercent: 10 });
    // The portal user is not staff, so it is dropped even though it has a membership.
    expect(res.members).toHaveLength(2);
    expect(reports.staffUsersByIds).toHaveBeenCalledWith(ORG, expect.arrayContaining(['u1', 'u2', 'portal']));
    expect(res.totals).toMatchObject({ members: 2, loggedMinutes: 2880, capacityMinutes: 9600, utilizationPercent: 30, onTimePercent: 50, billablePercent: 79.2 });
    // Overdue only counts tasks due before now, never in the future part of the range.
    expect(reports.overdueTasksByAssignee).toHaveBeenCalledWith(ORG, range.from, NOW);
  });

  it('honours a custom weekly capacity', async () => {
    const { service } = setup(base);
    const res = await service.utilization(USER, { ...range, hoursPerWeek: 20 }, NOW);
    expect(res.capacity.minutesPerMember).toBe(2400);
    expect(res.members.find((m) => m.user.id === 'u1')?.utilizationPercent).toBe(100);
  });
});

describe('workingDaysBetween', () => {
  it('counts Mon-Fri inclusive', () => {
    expect(workingDaysBetween(at('2026-11-02T00:00:00Z'), at('2026-11-08T00:00:00Z'))).toBe(5); // Mon..Sun
    expect(workingDaysBetween(at('2026-11-07T00:00:00Z'), at('2026-11-08T00:00:00Z'))).toBe(0); // weekend
    expect(workingDaysBetween(at('2026-11-09T00:00:00Z'), at('2026-11-02T00:00:00Z'))).toBe(0); // inverted
  });
});

describe('ReportsService.projectProfitability', () => {
  const data = {
    projectsForProfitability: [
      { id: 'P1', name: 'Hospital site', code: 'HOS-WEB', status: 'in_progress', budget: d(200000), client: { id: 'C1', name: 'CarePlus' } },
      { id: 'P2', name: 'Internal tool', code: null, status: 'planning', budget: null, client: null },
    ],
    invoicedByProject: new Map([['P1', { invoiced: d(150000), gross: d(177000), collected: d(100000), count: 2 }]]),
    timeByProjectAndRate: [
      { projectId: 'P1', billable: true, hourlyRate: d(1000), minutes: 3000 },
      { projectId: 'P1', billable: false, hourlyRate: null, minutes: 600 },
      { projectId: 'P2', billable: true, hourlyRate: null, minutes: 120 },
    ],
    taskCountsByProjectAndStatus: [
      { projectId: 'P1', status: 'done', count: 3 },
      { projectId: 'P1', status: 'todo', count: 1 },
    ],
  };

  it('estimates cost from logged hours and derives margin', async () => {
    const { service, reports } = setup(data);
    const res = await service.projectProfitability(USER, { hourlyCostInr: 800 }, NOW);

    expect(res.range).toBeNull();
    expect(reports.invoicedByProject).toHaveBeenCalledWith(ORG, undefined);
    expect(res.assumptions).toEqual({ hourlyCostInr: '800.00', costBasis: 'logged_hours_x_hourly_cost' });
    expect(res.projects[0]).toMatchObject({
      id: 'P1',
      invoicedInr: '150000.00',
      collectedInr: '100000.00',
      loggedMinutes: 3600,
      billableMinutes: 3000,
      billableValueInr: '50000.00',
      revenuePerLoggedHourInr: '2500.00',
      budgetInvoicedPercent: 75,
      estimatedCostInr: '48000.00',
      marginInr: '102000.00',
      marginPercent: 68,
      tasks: { total: 4, done: 3 },
    });
    expect(res.projects[1]).toMatchObject({ id: 'P2', invoicedInr: '0.00', estimatedCostInr: '1600.00', marginInr: '-1600.00', marginPercent: null, budgetInr: null });
    expect(res.totals).toEqual({
      projects: 2,
      invoicedInr: '150000.00',
      collectedInr: '100000.00',
      loggedMinutes: 3720,
      billableValueInr: '50000.00',
      revenuePerLoggedHourInr: '2419.35',
      estimatedCostInr: '49600.00',
      marginInr: '100400.00',
      marginPercent: 66.9,
    });
  });

  it('defaults to 500/hour and limits to a range when given', async () => {
    const { service, reports } = setup(data);
    const query = { from: at('2026-10-01T00:00:00Z'), to: at('2026-10-31T00:00:00Z') };
    const res = await service.projectProfitability(USER, query, NOW);
    expect(res.range).toEqual({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-31T00:00:00.000Z' });
    expect(reports.timeByProjectAndRate).toHaveBeenCalledWith(ORG, { from: query.from, to: query.to });
    expect(res.assumptions.hourlyCostInr).toBe('500.00');
    expect(res.projects[0]?.estimatedCostInr).toBe('30000.00');
  });
});

describe('ReportsService.clientLtv', () => {
  const data = {
    clientsForLifetime: [
      { id: 'C1', name: 'CarePlus', status: 'active', createdAt: at('2025-11-15T09:00:00Z'), churnedAt: null, updatedAt: NOW },
      { id: 'C2', name: 'Swarna', status: 'churned', createdAt: at('2026-05-15T09:00:00Z'), churnedAt: at('2026-08-15T09:00:00Z'), updatedAt: NOW },
    ],
    invoicedByClient: new Map([
      ['C1', { invoiced: d(240000), gross: d(283200), collected: d(200000), count: 4 }],
      ['C2', { invoiced: d(60000), gross: d(70800), collected: d(70800), count: 1 }],
    ]),
    wonDealsByClient: new Map([['C1', { count: 2, value: d(300000) }], ['C2', { count: 1, value: d(50000) }]]),
  };

  it('computes lifetime revenue, deal size and tenure per client', async () => {
    const { service, reports } = setup(data);
    const res = await service.clientLtv(USER, {}, NOW);

    expect(res.range).toBeNull();
    expect(reports.invoicedByClient).toHaveBeenCalledWith(ORG, undefined, undefined);
    expect(res.clients[0]).toEqual({
      id: 'C1',
      name: 'CarePlus',
      status: 'active',
      createdAt: '2025-11-15T09:00:00.000Z',
      tenureDays: 365,
      invoicedInr: '240000.00',
      grossInvoicedInr: '283200.00',
      collectedInr: '200000.00',
      invoiceCount: 4,
      avgMonthlyRevenueInr: '20013.70',
      wonDeals: 2,
      wonDealValueInr: '300000.00',
      avgDealSizeInr: '150000.00',
    });
    // Churned client: tenure stops at churnedAt.
    expect(res.clients[1]).toMatchObject({ id: 'C2', tenureDays: 92, avgMonthlyRevenueInr: '19850.54', avgDealSizeInr: '50000.00' });
    expect(res.summary).toEqual({
      clients: 2,
      totalInvoicedInr: '300000.00',
      totalCollectedInr: '270800.00',
      avgLtvInr: '150000.00',
      medianLtvInr: '150000.00',
      avgTenureDays: 229,
      wonDeals: 3,
      avgDealSizeInr: '116666.67',
    });
  });

  it('limits revenue to the range and measures tenure as of `to`', async () => {
    const { service, reports } = setup(data);
    const query = { from: at('2026-01-01T00:00:00Z'), to: at('2026-06-14T09:00:00Z') };
    const res = await service.clientLtv(USER, query, NOW);
    const range = { from: query.from, to: query.to };
    expect(reports.invoicedByClient).toHaveBeenCalledWith(ORG, undefined, range);
    expect(reports.wonDealsByClient).toHaveBeenCalledWith(ORG, range);
    expect(res.asOf).toBe('2026-06-14T09:00:00.000Z');
    expect(res.clients.find((c) => c.id === 'C2')?.tenureDays).toBe(30);
  });
});

describe('ReportsService.retention', () => {
  it('counts active / new / churned clients per month and the churn rate', async () => {
    const { service } = setup({
      clientsForLifetime: [
        { status: 'active', createdAt: at('2026-01-10T06:00:00Z'), churnedAt: null, updatedAt: NOW },
        { status: 'churned', createdAt: at('2026-02-10T06:00:00Z'), churnedAt: at('2026-09-12T06:00:00Z'), updatedAt: NOW },
        { status: 'active', createdAt: at('2026-09-05T06:00:00Z'), churnedAt: null, updatedAt: NOW },
        // Churned without churnedAt: falls back to updatedAt (Oct).
        { status: 'churned', createdAt: at('2026-10-03T06:00:00Z'), churnedAt: null, updatedAt: at('2026-10-25T06:00:00Z') },
        { status: 'paused', createdAt: at('2026-03-01T06:00:00Z'), churnedAt: null, updatedAt: NOW },
      ],
    });
    const res = await service.retention(USER, { from: at('2026-08-15T06:00:00Z'), to: at('2026-10-20T06:00:00Z') }, NOW);

    expect(res.months.map((m) => m.key)).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(res.months[0]).toMatchObject({ month: 'Aug 2026', startActive: 3, new: 0, churned: 0, endActive: 3, churnRatePercent: 0, retentionRatePercent: 100 });
    expect(res.months[1]).toMatchObject({ startActive: 3, new: 1, churned: 1, endActive: 3, churnRatePercent: 33.3, retentionRatePercent: 66.7 });
    // Oct: the client added and churned in the same month adds to exposure (3 + 1).
    expect(res.months[2]).toMatchObject({ startActive: 3, new: 1, churned: 1, endActive: 3, churnRatePercent: 25, retentionRatePercent: 75 });
    expect(res.summary).toEqual({ startActive: 3, endActive: 3, totalNew: 2, totalChurned: 2, avgMonthlyChurnPercent: 19.4, currentlyPaused: 1 });
  });
});

describe('ReportsService.sla', () => {
  it('measures first response, reply and resolution times by channel and assignee', async () => {
    const U1 = ref('u1', 'Asha Rao');
    const { service, reports } = setup({
      conversationsForSla: [
        { id: 'K1', channel: 'email', status: 'open', assignee: U1, createdAt: at('2026-11-10T10:00:00Z'), lastMessageAt: at('2026-11-10T11:10:00Z') },
        { id: 'K2', channel: 'whatsapp', status: 'closed', assignee: null, createdAt: at('2026-11-10T12:00:00Z'), lastMessageAt: at('2026-11-10T14:00:00Z') },
        { id: 'K3', channel: 'whatsapp', status: 'open', assignee: null, createdAt: at('2026-11-11T09:00:00Z'), lastMessageAt: at('2026-11-11T09:00:00Z') },
      ],
      messagesForSla: [
        { conversationId: 'K1', direction: 'inbound', at: at('2026-11-10T10:00:00Z') },
        { conversationId: 'K1', direction: 'inbound', at: at('2026-11-10T10:05:00Z') },
        { conversationId: 'K1', direction: 'outbound', at: at('2026-11-10T10:30:00Z') },
        { conversationId: 'K1', direction: 'inbound', at: at('2026-11-10T11:00:00Z') },
        { conversationId: 'K1', direction: 'outbound', at: at('2026-11-10T11:10:00Z') },
        { conversationId: 'K2', direction: 'outbound', at: at('2026-11-10T14:00:00Z') },
        { conversationId: 'K2', direction: 'inbound', at: at('2026-11-10T12:00:00Z') },
        { conversationId: 'K2', direction: 'outbound', at: at('2026-11-10T12:20:00Z') },
        { conversationId: 'K3', direction: 'inbound', at: at('2026-11-11T09:00:00Z') },
      ],
    });
    const res = await service.sla(USER, {}, NOW);

    expect(reports.messagesForSla).toHaveBeenCalledWith(ORG, ['K1', 'K2', 'K3']);
    expect(res.overall).toEqual({
      conversations: 3,
      responded: 2,
      awaitingFirstResponse: 1,
      resolved: 1,
      avgFirstResponseMinutes: 25,
      medianFirstResponseMinutes: 25,
      avgReplyMinutes: 20,
      avgResolutionMinutes: 120,
      medianResolutionMinutes: 120,
    });
    expect(res.byChannel.map((c) => [c.channel, c.conversations, c.avgFirstResponseMinutes])).toEqual([
      ['whatsapp', 2, 20],
      ['email', 1, 30],
    ]);
    expect(res.byAssignee[0]).toMatchObject({ assignee: null, conversations: 2, awaitingFirstResponse: 1 });
    expect(res.byAssignee[1]).toMatchObject({ assignee: { id: 'u1', name: 'Asha Rao' }, avgReplyMinutes: 20 });
  });

  it('returns null averages when there is nothing to measure', async () => {
    const { service, reports } = setup();
    const res = await service.sla(USER, {}, NOW);
    expect(reports.messagesForSla).toHaveBeenCalledWith(ORG, []);
    expect(res.overall).toMatchObject({ conversations: 0, avgFirstResponseMinutes: null, avgResolutionMinutes: null });
    expect(res.byChannel).toEqual([]);
  });
});
