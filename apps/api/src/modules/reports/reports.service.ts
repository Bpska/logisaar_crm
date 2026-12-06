import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toUserRef } from '../../common/mapping/serialize';
import type { RequestUser } from '../../common/types/request-user';
import { toTaskDto } from '../tasks/tasks.mapper';
import { TasksRepository } from '../tasks/tasks.repository';
import { buildAgeingReport } from './ageing';
import type { AgeingReport } from './ageing';
import type {
  ClientLtvReportDto,
  DashboardResponseDto,
  LeadSourceRoiReportDto,
  ProjectProfitabilityQueryDto,
  ProjectProfitabilityReportDto,
  ProjectsReportDto,
  ReportRangeQueryDto,
  RetentionReportDto,
  RevenueByServiceReportDto,
  SalesFunnelQueryDto,
  SalesFunnelReportDto,
  SalesReportDto,
  SlaReportDto,
  UtilizationQueryDto,
  UtilizationReportDto,
} from './dto/reports.dto';
import {
  bucketByMonth,
  lastMonthKeys,
  mergePipelineStages,
  percentage,
  safeTimezone,
  totalForCurrentMonth,
  windowStart,
} from './reports.aggregate';
import {
  buildClientLtv,
  buildDealFunnel,
  buildLeadSourceRoi,
  buildProjectProfitability,
  buildRetention,
  buildRevenueByService,
  buildSalesFunnel,
  buildSla,
  buildUtilization,
  DEFAULT_HOURLY_COST_INR,
  monthKeysBetween,
  workingDaysBetween,
} from './reports.analytics';
import { ACTIVE_PROJECT_STATUSES, ReportsRepository } from './reports.repository';

const DAY_MS = 86_400_000;
const MY_TASKS_LIMIT = 10;
const DEFAULT_HOURS_PER_WEEK = 40;

const isoRange = (r: { from: Date; to: Date }) => ({ from: r.from.toISOString(), to: r.to.toISOString() });

/** Pure: resolves the `from`/`to` query into a valid range. */
export function resolveRange(query: ReportRangeQueryDto, defaultDays: number, now: Date = new Date()): { from: Date; to: Date } {
  const to = query.to ?? now;
  const from = query.from ?? new Date(to.getTime() - defaultDays * DAY_MS);
  if (from.getTime() > to.getTime()) throw new BadRequestException({ message: '`from` must not be after `to`', details: { field: 'from' } });
  return { from, to };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly reports: ReportsRepository,
    private readonly tasks: TasksRepository,
  ) {}

  /** Exactly the shape the web dashboard reads. */
  async dashboard(user: RequestUser, now: Date = new Date()): Promise<DashboardResponseDto> {
    const orgId = user.organizationId;
    const tz = safeTimezone(await this.reports.orgTimezone(orgId));
    const since = windowStart((lastMonthKeys(now, 6, tz)[0] as string));

    const [openLeads, activeProjects, overdueTasks, outstanding, leadsBySource, stages, stageTotals, wonDeals, payments, myTasks] =
      await Promise.all([
        this.reports.countOpenLeads(orgId),
        this.reports.countActiveProjects(orgId),
        this.reports.countOverdueTasks(orgId, now),
        this.reports.outstandingInvoiceBalance(orgId),
        this.reports.leadsBySource(orgId),
        this.reports.openStages(orgId),
        this.reports.openDealTotalsByStage(orgId),
        this.reports.wonDealsSince(orgId, since),
        this.reports.succeededPaymentsSince(orgId, since),
        this.tasks.openForAssignee(orgId, user.id, MY_TASKS_LIMIT),
      ]);

    return {
      kpis: {
        openLeads,
        wonThisMonthInr: totalForCurrentMonth(wonDeals, now, tz).toFixed(2),
        activeProjects,
        overdueTasks,
        outstandingInvoicesInr: outstanding.toFixed(2),
      },
      leadsBySource,
      pipelineByStage: mergePipelineStages(stages, stageTotals),
      revenueLast6Months: bucketByMonth(payments, now, tz, 6),
      myTasks: myTasks.map(toTaskDto),
    };
  }

  async sales(user: RequestUser, query: ReportRangeQueryDto, now: Date = new Date()): Promise<SalesReportDto> {
    const orgId = user.organizationId;
    const { from, to } = resolveRange(query, 90, now);
    const [byStatus, bySourceStatus, won, lost, open, owners] = await Promise.all([
      this.reports.leadCountsByStatus(orgId, from, to),
      this.reports.leadCountsBySourceAndStatus(orgId, from, to),
      this.reports.dealOutcome(orgId, 'won', from, to),
      this.reports.dealOutcome(orgId, 'lost', from, to),
      this.reports.openDealPipeline(orgId),
      this.reports.wonByOwner(orgId, from, to),
    ]);

    const count = (status: string) => byStatus.find((s) => s.status === status)?.count ?? 0;
    const created = byStatus.reduce((n, s) => n + s.count, 0);
    const sources = new Map<string, { count: number; won: number }>();
    for (const r of bySourceStatus) {
      const entry = sources.get(r.source) ?? { count: 0, won: 0 };
      entry.count += r.count;
      if (r.status === 'won') entry.won += r.count;
      sources.set(r.source, entry);
    }

    return {
      range: { from: from.toISOString(), to: to.toISOString() },
      leads: {
        created,
        won: count('won'),
        lost: count('lost'),
        open: created - count('won') - count('lost'),
        conversionRatePercent: percentage(count('won'), created),
      },
      leadsByStatus: byStatus.sort((a, b) => b.count - a.count),
      leadsBySource: [...sources.entries()]
        .map(([source, v]) => ({ source, count: v.count, won: v.won, conversionRatePercent: percentage(v.won, v.count) }))
        .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source)),
      deals: {
        wonCount: won.count,
        wonValueInr: won.value.toFixed(2),
        lostCount: lost.count,
        lostValueInr: lost.value.toFixed(2),
        avgWonValueInr: (won.count > 0 ? won.value.div(won.count) : new Prisma.Decimal(0)).toFixed(2),
        winRatePercent: percentage(won.count, won.count + lost.count),
        openCount: open.count,
        openValueInr: open.value.toFixed(2),
        weightedOpenValueInr: open.weighted.toFixed(2),
      },
      topOwners: owners.slice(0, 10).map((o) => ({ owner: toUserRef(o.owner), wonCount: o.count, wonValueInr: o.value.toFixed(2) })),
    };
  }

  async projects(user: RequestUser, query: ReportRangeQueryDto, now: Date = new Date()): Promise<ProjectsReportDto> {
    const orgId = user.organizationId;
    const { from, to } = resolveRange(query, 30, now);
    const [projects, taskStatuses, taskCounts, time] = await Promise.all([
      this.reports.projectsOverview(orgId),
      this.reports.taskCountsByStatus(orgId),
      this.reports.openTaskCountsByProject(orgId, now),
      this.reports.timeTotals(orgId, from, to),
    ]);

    const closed = new Set(['completed', 'cancelled']);
    const isOverdue = (p: { status: string; dueDate: Date | null }) => !closed.has(p.status) && p.dueDate !== null && p.dueDate.getTime() < now.getTime();
    const taskTotals = new Map(taskCounts.map((t) => [t.projectId, t]));
    const statusCounts = new Map<string, number>();
    for (const p of projects) statusCounts.set(p.status, (statusCounts.get(p.status) ?? 0) + 1);

    const live = projects.filter((p) => !closed.has(p.status));
    const atRisk = live
      .map((p) => {
        const t = taskTotals.get(p.id);
        const reasons: string[] = [];
        if (isOverdue(p)) reasons.push('project_overdue');
        if ((t?.overdue ?? 0) > 0) reasons.push('overdue_tasks');
        if (p.status === 'on_hold') reasons.push('on_hold');
        return { p, t, reasons };
      })
      .filter((x) => x.reasons.length > 0)
      .sort((a, b) => b.reasons.length - a.reasons.length || (b.t?.overdue ?? 0) - (a.t?.overdue ?? 0) || a.p.name.localeCompare(b.p.name))
      .slice(0, 10)
      .map(({ p, t, reasons }) => ({
        id: p.id,
        name: p.name,
        client: p.client,
        status: p.status,
        progressPercent: p.progressPercent,
        dueDate: p.dueDate ? p.dueDate.toISOString() : null,
        openTasks: t?.open ?? 0,
        overdueTasks: t?.overdue ?? 0,
        reasons,
      }));

    const taskTotal = taskStatuses.reduce((n, s) => n + s.count, 0);
    const done = taskStatuses.find((s) => s.status === 'done')?.count ?? 0;
    return {
      range: { from: from.toISOString(), to: to.toISOString() },
      projects: {
        total: projects.length,
        active: projects.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status)).length,
        completed: statusCounts.get('completed') ?? 0,
        overdue: projects.filter(isOverdue).length,
        avgProgressPercent: live.length ? Math.round(live.reduce((n, p) => n + p.progressPercent, 0) / live.length) : 0,
      },
      projectsByStatus: [...statusCounts.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
      tasks: {
        total: taskTotal,
        done,
        open: taskTotal - done,
        overdue: taskCounts.reduce((n, t) => n + t.overdue, 0),
        completionRatePercent: percentage(done, taskTotal),
      },
      tasksByStatus: taskStatuses.sort((a, b) => b.count - a.count),
      time,
      atRisk,
    };
  }

  async invoiceAgeing(user: RequestUser, now: Date = new Date()): Promise<AgeingReport> {
    const rows = await this.reports.outstandingInvoicesForAgeing(user.organizationId);
    return buildAgeingReport(
      rows.map((r) => ({ id: r.id, invoiceNumber: r.invoiceNumber, clientId: r.clientId, clientName: r.client.name, dueDate: r.dueDate, balanceDue: r.balanceDue.toNumber() })),
      now,
    );
  }

  // ----- Analytics reports ---------------------------------------------------

  /** Lead-status funnel for leads created in the range (default 90 days), with stage-to-stage conversion. */
  async salesFunnel(user: RequestUser, query: SalesFunnelQueryDto, now: Date = new Date()): Promise<SalesFunnelReportDto> {
    const orgId = user.organizationId;
    const range = resolveRange(query, 90, now);
    const filters = { source: query.source, ownerId: query.ownerId };
    const [counts, history, pipelines, deals] = await Promise.all([
      this.reports.funnelStatusCounts(orgId, range, filters),
      this.reports.lostLeadStatusHistory(orgId, range, filters),
      this.reports.funnelPipelines(orgId),
      this.reports.dealsForFunnel(orgId, range, filters),
    ]);
    return { range: isoRange(range), ...buildSalesFunnel(counts, history), deals: buildDealFunnel(pipelines, deals) };
  }

  /** Per lead source: volume, conversion to client and attributed revenue. No cost data exists, so no spend-based ROI. */
  async leadSourceRoi(user: RequestUser, query: ReportRangeQueryDto, now: Date = new Date()): Promise<LeadSourceRoiReportDto> {
    const orgId = user.organizationId;
    const range = resolveRange(query, 90, now);
    const leads = await this.reports.leadsForSourceRoi(orgId, range);
    const clientIds = [...new Set(leads.flatMap((l) => (l.convertedClientId ? [l.convertedClientId] : [])))];
    const [dealValue, invoiced] = await Promise.all([
      this.reports.wonDealValueByLead(orgId, leads.map((l) => l.id)),
      this.reports.invoicedByClient(orgId, clientIds),
    ]);
    return { range: isoRange(range), ...buildLeadSourceRoi(leads, dealValue, invoiced) };
  }

  /** Issued invoice line-item revenue by service / service type. Line items have no package link, so packages roll up into their service. */
  async revenueByService(user: RequestUser, query: ReportRangeQueryDto, now: Date = new Date()): Promise<RevenueByServiceReportDto> {
    const orgId = user.organizationId;
    const range = resolveRange(query, 90, now);
    const [rows, wonDeals] = await Promise.all([this.reports.invoiceItemRevenueByService(orgId, range), this.reports.wonDealsByServiceType(orgId, range)]);
    const services = await this.reports.servicesByIds(orgId, rows.flatMap((r) => (r.serviceId ? [r.serviceId] : [])));
    return { range: isoRange(range), ...buildRevenueByService(rows, services, wonDeals) };
  }

  /**
   * Per staff member: tasks completed (and on time) / open / overdue, active projects, open estimates and
   * time logged vs capacity in the range (default 30 days). No capacity field exists, so capacity is
   * `hoursPerWeek` (default 40) over the Mon-Fri days in the range.
   */
  async utilization(user: RequestUser, query: UtilizationQueryDto, now: Date = new Date()): Promise<UtilizationReportDto> {
    const orgId = user.organizationId;
    const range = resolveRange(query, 30, now);
    const overdueUntil = new Date(Math.min(range.to.getTime(), now.getTime()));
    const [completed, open, overdue, time, estimates, projects] = await Promise.all([
      this.reports.completedTasksByAssignee(orgId, range),
      this.reports.openTasksByAssigneeAndStatus(orgId),
      this.reports.overdueTasksByAssignee(orgId, range.from, overdueUntil),
      this.reports.timeByUser(orgId, range),
      this.reports.openTaskEstimatesByAssignee(orgId),
      this.reports.activeProjectCountsByMember(orgId),
    ]);
    const ids = new Set<string>([
      ...completed.map((r) => r.assigneeId),
      ...open.map((r) => r.assigneeId),
      ...overdue.map((r) => r.assigneeId),
      ...time.map((r) => r.userId),
      ...projects.map((r) => r.userId),
    ]);
    const users = await this.reports.staffUsersByIds(orgId, [...ids]);
    const capacity = { hoursPerWeek: query.hoursPerWeek ?? DEFAULT_HOURS_PER_WEEK, workingDays: workingDaysBetween(range.from, range.to) };
    return { range: isoRange(range), ...buildUtilization({ completed, open, overdue, time, estimates, projects, users, capacity }) };
  }

  /**
   * Per project: invoiced revenue vs logged effort and estimated margin. Lifetime unless `from`/`to` is
   * given. No internal cost rate exists, so cost = logged hours x `hourlyCostInr` (default 500).
   */
  async projectProfitability(user: RequestUser, query: ProjectProfitabilityQueryDto, now: Date = new Date()): Promise<ProjectProfitabilityReportDto> {
    const orgId = user.organizationId;
    const range = query.from || query.to ? resolveRange(query, 90, now) : undefined;
    const [projects, invoiced, time, tasks] = await Promise.all([
      this.reports.projectsForProfitability(orgId),
      this.reports.invoicedByProject(orgId, range),
      this.reports.timeByProjectAndRate(orgId, range),
      this.reports.taskCountsByProjectAndStatus(orgId),
    ]);
    const hourlyCost = new Prisma.Decimal(query.hourlyCostInr ?? DEFAULT_HOURLY_COST_INR);
    return { range: range ? isoRange(range) : null, ...buildProjectProfitability(projects, invoiced, time, tasks, hourlyCost) };
  }

  /**
   * Per client: issued revenue (ex-GST), collections, won-deal count / average size and tenure.
   * Lifetime unless `from`/`to` is given (then invoices issued / deals won in the range, tenure as of `to`).
   */
  async clientLtv(user: RequestUser, query: ReportRangeQueryDto = {}, now: Date = new Date()): Promise<ClientLtvReportDto> {
    const orgId = user.organizationId;
    const range = query.from || query.to ? resolveRange(query, 365, now) : undefined;
    const [clients, invoiced, deals] = await Promise.all([
      this.reports.clientsForLifetime(orgId),
      this.reports.invoicedByClient(orgId, undefined, range),
      this.reports.wonDealsByClient(orgId, range),
    ]);
    const asOf = range && range.to.getTime() < now.getTime() ? range.to : now;
    return { range: range ? isoRange(range) : null, ...buildClientLtv(clients, invoiced, asOf, deals) };
  }

  /** Month-over-month active / new / churned clients in the org timezone (default last 12 months, max 36). */
  async retention(user: RequestUser, query: ReportRangeQueryDto, now: Date = new Date()): Promise<RetentionReportDto> {
    const orgId = user.organizationId;
    const range = resolveRange(query, 334, now); // ~11 months back => 12 month buckets
    const [tz, clients] = await Promise.all([this.reports.orgTimezone(orgId), this.reports.clientsForLifetime(orgId)]);
    const timeZone = safeTimezone(tz);
    return { range: isoRange(range), ...buildRetention(clients, monthKeysBetween(range.from, range.to, timeZone), timeZone) };
  }

  /** First-response, reply and (approximate) resolution times for email/WhatsApp conversations opened in the range (default 30 days). */
  async sla(user: RequestUser, query: ReportRangeQueryDto, now: Date = new Date()): Promise<SlaReportDto> {
    const orgId = user.organizationId;
    const range = resolveRange(query, 30, now);
    const conversations = await this.reports.conversationsForSla(orgId, range);
    const messages = await this.reports.messagesForSla(orgId, conversations.map((c) => c.id));
    return { range: isoRange(range), ...buildSla(conversations, messages) };
  }
}
