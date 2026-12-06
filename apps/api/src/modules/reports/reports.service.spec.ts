import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RequestUser } from '../../common/types/request-user';
import type { TaskRow } from '../tasks/tasks.repository';
import { resolveRange, ReportsService } from './reports.service';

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

function taskRow(): TaskRow {
  return {
    id: 't1',
    organizationId: ORG,
    projectId: 'p1',
    milestoneId: null,
    parentTaskId: null,
    assigneeId: USER.id,
    createdById: null,
    title: 'Ship it',
    description: null,
    status: 'in_progress',
    priority: 'high',
    startDate: null,
    dueDate: new Date('2026-11-16T00:00:00Z'),
    completedAt: null,
    estimateHours: d('2.5'),
    checklist: [],
    labels: [],
    position: 1000,
    isClientVisible: false,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    project: { id: 'p1', name: 'KIMS' },
    assignee: null,
  };
}

function setup() {
  const reports = {
    orgTimezone: jest.fn().mockResolvedValue('Asia/Kolkata'),
    countOpenLeads: jest.fn().mockResolvedValue(12),
    countActiveProjects: jest.fn().mockResolvedValue(4),
    countOverdueTasks: jest.fn().mockResolvedValue(3),
    outstandingInvoiceBalance: jest.fn().mockResolvedValue(d('118000.5')),
    leadsBySource: jest.fn().mockResolvedValue([{ source: 'website', count: 7 }, { source: 'referral', count: 3 }]),
    openStages: jest.fn().mockResolvedValue([
      { id: 's1', name: 'New', position: 0, pipelineOrder: 0 },
      { id: 's2', name: 'Proposal', position: 1, pipelineOrder: 0 },
    ]),
    openDealTotalsByStage: jest.fn().mockResolvedValue([{ stageId: 's2', count: 2, value: d('450000') }]),
    wonDealsSince: jest.fn().mockResolvedValue([
      { at: new Date('2026-11-03T00:00:00Z'), amount: d('200000') },
      { at: new Date('2026-10-03T00:00:00Z'), amount: d('999') },
    ]),
    succeededPaymentsSince: jest.fn().mockResolvedValue([
      { at: new Date('2026-11-04T00:00:00Z'), amount: d('50000') },
      { at: new Date('2026-09-04T00:00:00Z'), amount: d('70000.25') },
    ]),
    leadCountsByStatus: jest.fn().mockResolvedValue([
      { status: 'new', count: 6 },
      { status: 'won', count: 3 },
      { status: 'lost', count: 1 },
    ]),
    leadCountsBySourceAndStatus: jest.fn().mockResolvedValue([
      { source: 'website', status: 'won', count: 2 },
      { source: 'website', status: 'new', count: 4 },
      { source: 'referral', status: 'won', count: 1 },
    ]),
    dealOutcome: jest.fn((_o: string, status: string) =>
      Promise.resolve(status === 'won' ? { count: 3, value: d('300000') } : { count: 1, value: d('50000') }),
    ),
    openDealPipeline: jest.fn().mockResolvedValue({ count: 5, value: d('900000'), weighted: d('350000.5') }),
    wonByOwner: jest.fn().mockResolvedValue([{ owner: null, count: 3, value: d('300000') }]),
    projectsOverview: jest.fn().mockResolvedValue([
      { id: 'p1', name: 'KIMS', status: 'in_progress', progressPercent: 40, dueDate: new Date('2026-11-01T00:00:00Z'), client: { id: 'c1', name: 'KIMS' } },
      { id: 'p2', name: 'Swarna', status: 'completed', progressPercent: 100, dueDate: null, client: { id: 'c2', name: 'Swarna' } },
      { id: 'p3', name: 'Desi Roots', status: 'planning', progressPercent: 0, dueDate: new Date('2027-01-01T00:00:00Z'), client: null },
    ]),
    taskCountsByStatus: jest.fn().mockResolvedValue([{ status: 'done', count: 6 }, { status: 'todo', count: 4 }]),
    openTaskCountsByProject: jest.fn().mockResolvedValue([{ projectId: 'p1', open: 3, overdue: 2 }]),
    timeTotals: jest.fn().mockResolvedValue({ totalMinutes: 600, billableMinutes: 480 }),
  };
  const tasks = { openForAssignee: jest.fn().mockResolvedValue([taskRow()]) };
  return { service: new ReportsService(reports as never, tasks as never), reports, tasks };
}

describe('ReportsService.dashboard', () => {
  it('returns exactly the shape apps/web reads', async () => {
    const { service, tasks } = setup();
    const dash = await service.dashboard(USER, NOW);

    expect(Object.keys(dash).sort()).toEqual(['kpis', 'leadsBySource', 'myTasks', 'pipelineByStage', 'revenueLast6Months']);
    expect(dash.kpis).toEqual({
      openLeads: 12,
      wonThisMonthInr: '200000.00',
      activeProjects: 4,
      overdueTasks: 3,
      outstandingInvoicesInr: '118000.50',
    });
    expect(dash.leadsBySource).toEqual([{ source: 'website', count: 7 }, { source: 'referral', count: 3 }]);
    expect(dash.pipelineByStage).toEqual([
      { stage: 'New', valueInr: '0.00', count: 0 },
      { stage: 'Proposal', valueInr: '450000.00', count: 2 },
    ]);
    expect(dash.revenueLast6Months).toHaveLength(6);
    expect(dash.revenueLast6Months.at(-1)).toEqual({ month: 'Nov 2026', amountInr: '50000.00' });
    expect(dash.revenueLast6Months[3]).toEqual({ month: 'Sep 2026', amountInr: '70000.25' });
    expect(dash.myTasks).toHaveLength(1);
    expect(dash.myTasks[0]).toMatchObject({ id: 't1', title: 'Ship it', estimateHours: '2.50', project: { id: 'p1', name: 'KIMS' } });
    expect(tasks.openForAssignee).toHaveBeenCalledWith(ORG, USER.id, 10);
  });

  it('scopes every aggregate to the caller organization', async () => {
    const { service, reports } = setup();
    await service.dashboard(USER, NOW);
    for (const fn of [
      reports.countOpenLeads,
      reports.countActiveProjects,
      reports.countOverdueTasks,
      reports.outstandingInvoiceBalance,
      reports.leadsBySource,
      reports.openStages,
      reports.openDealTotalsByStage,
      reports.wonDealsSince,
      reports.succeededPaymentsSince,
    ]) {
      expect(fn.mock.calls[0]?.[0]).toBe(ORG);
    }
  });

  it('copes with an empty organization', async () => {
    const { service, reports, tasks } = setup();
    reports.countOpenLeads.mockResolvedValue(0);
    reports.outstandingInvoiceBalance.mockResolvedValue(d(0));
    reports.leadsBySource.mockResolvedValue([]);
    reports.openStages.mockResolvedValue([]);
    reports.openDealTotalsByStage.mockResolvedValue([]);
    reports.wonDealsSince.mockResolvedValue([]);
    reports.succeededPaymentsSince.mockResolvedValue([]);
    tasks.openForAssignee.mockResolvedValue([]);
    const dash = await service.dashboard(USER, NOW);
    expect(dash.kpis.wonThisMonthInr).toBe('0.00');
    expect(dash.pipelineByStage).toEqual([]);
    expect(dash.revenueLast6Months.every((r) => r.amountInr === '0.00')).toBe(true);
    expect(dash.myTasks).toEqual([]);
  });
});

describe('ReportsService.sales', () => {
  it('derives conversion rates, deal win rate and weighted pipeline', async () => {
    const { service } = setup();
    const report = await service.sales(USER, {}, NOW);
    expect(report.leads).toEqual({ created: 10, won: 3, lost: 1, open: 6, conversionRatePercent: 30 });
    expect(report.leadsBySource[0]).toEqual({ source: 'website', count: 6, won: 2, conversionRatePercent: 33 });
    expect(report.deals).toMatchObject({
      wonCount: 3,
      wonValueInr: '300000.00',
      avgWonValueInr: '100000.00',
      winRatePercent: 75,
      openValueInr: '900000.00',
      weightedOpenValueInr: '350000.50',
    });
    expect(report.range.to).toBe(NOW.toISOString());
  });
});

describe('ReportsService.projects', () => {
  it('flags overdue / overdue-task projects and computes completion', async () => {
    const { service } = setup();
    const report = await service.projects(USER, {}, NOW);
    expect(report.projects).toEqual({ total: 3, active: 1, completed: 1, overdue: 1, avgProgressPercent: 20 });
    expect(report.tasks).toEqual({ total: 10, done: 6, open: 4, overdue: 2, completionRatePercent: 60 });
    expect(report.atRisk).toHaveLength(1);
    expect(report.atRisk[0]).toMatchObject({ id: 'p1', openTasks: 3, overdueTasks: 2, reasons: ['project_overdue', 'overdue_tasks'] });
    expect(report.time).toEqual({ totalMinutes: 600, billableMinutes: 480 });
  });
});

describe('resolveRange', () => {
  it('defaults to the trailing window and rejects inverted ranges', () => {
    const { from, to } = resolveRange({}, 30, NOW);
    expect(to).toEqual(NOW);
    expect(NOW.getTime() - from.getTime()).toBe(30 * 86_400_000);
    expect(() => resolveRange({ from: new Date('2026-12-01'), to: new Date('2026-11-01') }, 30, NOW)).toThrow(BadRequestException);
  });
});
