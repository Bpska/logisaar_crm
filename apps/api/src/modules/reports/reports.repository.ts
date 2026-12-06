import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { InvoiceStatus, LeadSource, LeadStatus, ProjectStatus, TaskStatus } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import type { UserRefRow } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { StageInfo, StageTotals } from './reports.aggregate';
import type { FunnelDealRow, FunnelPipelineRow, InvoicedTotals, LeadStatusHistoryRow, ServiceInfo, ServiceRevenueRow, SlaMessageRow } from './reports.analytics';

const OUTSTANDING_INVOICE_STATUSES = ['sent', 'partially_paid', 'overdue'] as const;
/** Invoices that count as revenue (issued, not draft/void). */
export const REVENUE_INVOICE_STATUSES: InvoiceStatus[] = ['sent', 'partially_paid', 'paid', 'overdue'];

export interface DateRange {
  from: Date;
  to: Date;
}
/** Projects that count as "active" on the dashboard. */
export const ACTIVE_PROJECT_STATUSES: ProjectStatus[] = ['in_progress', 'in_review'];

/**
 * Read-only aggregate queries for reports. Not a BaseRepository (it spans models), so
 * EVERY query scopes `organizationId` and `deletedAt: null` itself, on related models too.
 */
@Injectable()
export class ReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private live(orgId: string) {
    return { organizationId: orgId, deletedAt: null } as const;
  }

  async orgTimezone(orgId: string): Promise<string | null> {
    const org = await this.prisma.organization.findFirst({ where: { id: orgId, deletedAt: null }, select: { timezone: true } });
    return org?.timezone ?? null;
  }

  /** Every invoice with an outstanding balance, for the ageing report. */
  async outstandingInvoicesForAgeing(orgId: string) {
    return this.prisma.invoice.findMany({
      where: { ...this.live(orgId), status: { in: [...OUTSTANDING_INVOICE_STATUSES] }, balanceDue: { gt: 0 } },
      select: { id: true, invoiceNumber: true, dueDate: true, balanceDue: true, clientId: true, client: { select: { name: true } } },
    });
  }

  // ----- Dashboard ---------------------------------------------------------

  countOpenLeads(orgId: string): Promise<number> {
    return this.prisma.lead.count({ where: { ...this.live(orgId), status: { notIn: ['won', 'lost'] } } });
  }

  countActiveProjects(orgId: string): Promise<number> {
    return this.prisma.project.count({ where: { ...this.live(orgId), status: { in: ACTIVE_PROJECT_STATUSES } } });
  }

  countOverdueTasks(orgId: string, now: Date): Promise<number> {
    return this.prisma.task.count({ where: { ...this.live(orgId), status: { not: 'done' }, dueDate: { lt: now } } });
  }

  async outstandingInvoiceBalance(orgId: string): Promise<Prisma.Decimal> {
    const agg = await this.prisma.invoice.aggregate({
      where: { ...this.live(orgId), status: { in: [...OUTSTANDING_INVOICE_STATUSES] } },
      _sum: { balanceDue: true },
    });
    return agg._sum.balanceDue ?? new Prisma.Decimal(0);
  }

  async leadsBySource(orgId: string): Promise<{ source: string; count: number }[]> {
    const rows = await this.prisma.lead.groupBy({ by: ['source'], where: this.live(orgId), _count: { _all: true } });
    return rows.map((r) => ({ source: r.source, count: r._count._all })).sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
  }

  async openStages(orgId: string): Promise<StageInfo[]> {
    const rows = await this.prisma.pipelineStage.findMany({
      where: { ...this.live(orgId), isWon: false, isLost: false, pipeline: this.live(orgId) },
      select: { id: true, name: true, position: true, pipeline: { select: { isDefault: true, createdAt: true } } },
    });
    // Default pipeline first, then by creation order.
    const order = [...new Set(rows.map((r) => r.pipeline))]
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt.getTime() - b.createdAt.getTime());
    return rows.map((r) => ({ id: r.id, name: r.name, position: r.position, pipelineOrder: order.indexOf(r.pipeline) }));
  }

  async openDealTotalsByStage(orgId: string): Promise<StageTotals[]> {
    const rows = await this.prisma.deal.groupBy({
      by: ['stageId'],
      where: { ...this.live(orgId), status: 'open' },
      _sum: { valueInr: true },
      _count: { _all: true },
    });
    return rows.map((r) => ({ stageId: r.stageId, count: r._count._all, value: r._sum.valueInr ?? new Prisma.Decimal(0) }));
  }

  /** Won deals since `since` (callers narrow to a month in the org timezone). */
  async wonDealsSince(orgId: string, since: Date): Promise<{ at: Date; amount: Prisma.Decimal }[]> {
    const rows = await this.prisma.deal.findMany({
      where: { ...this.live(orgId), status: 'won', wonAt: { gte: since } },
      select: { wonAt: true, valueInr: true },
    });
    return rows.flatMap((r) => (r.wonAt ? [{ at: r.wonAt, amount: r.valueInr }] : []));
  }

  async succeededPaymentsSince(orgId: string, since: Date): Promise<{ at: Date; amount: Prisma.Decimal }[]> {
    const rows = await this.prisma.payment.findMany({
      where: { ...this.live(orgId), status: 'succeeded', paidAt: { gte: since } },
      select: { paidAt: true, amount: true },
    });
    return rows.map((r) => ({ at: r.paidAt, amount: r.amount }));
  }

  // ----- Sales report ------------------------------------------------------

  async leadCountsByStatus(orgId: string, from: Date, to: Date): Promise<{ status: LeadStatus; count: number }[]> {
    const rows = await this.prisma.lead.groupBy({
      by: ['status'],
      where: { ...this.live(orgId), createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ status: r.status, count: r._count._all }));
  }

  async leadCountsBySourceAndStatus(orgId: string, from: Date, to: Date): Promise<{ source: string; status: LeadStatus; count: number }[]> {
    const rows = await this.prisma.lead.groupBy({
      by: ['source', 'status'],
      where: { ...this.live(orgId), createdAt: { gte: from, lte: to } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ source: r.source, status: r.status, count: r._count._all }));
  }

  async dealOutcome(orgId: string, status: 'won' | 'lost', from: Date, to: Date): Promise<{ count: number; value: Prisma.Decimal }> {
    const agg = await this.prisma.deal.aggregate({
      where: { ...this.live(orgId), status, ...(status === 'won' ? { wonAt: { gte: from, lte: to } } : { lostAt: { gte: from, lte: to } }) },
      _sum: { valueInr: true },
      _count: { _all: true },
    });
    return { count: agg._count._all, value: agg._sum.valueInr ?? new Prisma.Decimal(0) };
  }

  async openDealPipeline(orgId: string): Promise<{ count: number; value: Prisma.Decimal; weighted: Prisma.Decimal }> {
    const deals = await this.prisma.deal.findMany({
      where: { ...this.live(orgId), status: 'open' },
      select: { valueInr: true, probability: true },
    });
    let value = new Prisma.Decimal(0);
    let weighted = new Prisma.Decimal(0);
    for (const d of deals) {
      value = value.add(d.valueInr);
      weighted = weighted.add(d.valueInr.mul(d.probability).div(100));
    }
    return { count: deals.length, value, weighted };
  }

  async wonByOwner(orgId: string, from: Date, to: Date): Promise<{ owner: UserRefRow | null; count: number; value: Prisma.Decimal }[]> {
    const groups = await this.prisma.deal.groupBy({
      by: ['ownerId'],
      where: { ...this.live(orgId), status: 'won', wonAt: { gte: from, lte: to } },
      _sum: { valueInr: true },
      _count: { _all: true },
    });
    const ids = groups.flatMap((g) => (g.ownerId ? [g.ownerId] : []));
    const users = await this.prisma.user.findMany({ where: { organizationId: orgId, id: { in: ids } }, select: USER_REF_SELECT });
    const byId = new Map(users.map((u) => [u.id, u]));
    return groups
      .map((g) => ({ owner: g.ownerId ? (byId.get(g.ownerId) ?? null) : null, count: g._count._all, value: g._sum.valueInr ?? new Prisma.Decimal(0) }))
      .sort((a, b) => b.value.comparedTo(a.value));
  }

  // ----- Projects report ---------------------------------------------------

  async projectsOverview(orgId: string) {
    return this.prisma.project.findMany({
      where: this.live(orgId),
      select: {
        id: true,
        name: true,
        status: true,
        progressPercent: true,
        dueDate: true,
        client: { select: { id: true, name: true } },
      },
    });
  }

  async taskCountsByStatus(orgId: string): Promise<{ status: TaskStatus; count: number }[]> {
    const rows = await this.prisma.task.groupBy({ by: ['status'], where: this.live(orgId), _count: { _all: true } });
    return rows.map((r) => ({ status: r.status, count: r._count._all }));
  }

  /** Per project: open and overdue task counts (only projects that have open tasks). */
  async openTaskCountsByProject(orgId: string, now: Date): Promise<{ projectId: string; open: number; overdue: number }[]> {
    const [open, overdue] = await Promise.all([
      this.prisma.task.groupBy({ by: ['projectId'], where: { ...this.live(orgId), projectId: { not: null }, status: { not: 'done' } }, _count: { _all: true } }),
      this.prisma.task.groupBy({
        by: ['projectId'],
        where: { ...this.live(orgId), projectId: { not: null }, status: { not: 'done' }, dueDate: { lt: now } },
        _count: { _all: true },
      }),
    ]);
    const overdueBy = new Map(overdue.map((r) => [r.projectId, r._count._all]));
    return open.flatMap((r) => (r.projectId ? [{ projectId: r.projectId, open: r._count._all, overdue: overdueBy.get(r.projectId) ?? 0 }] : []));
  }

  async timeTotals(orgId: string, from: Date, to: Date): Promise<{ totalMinutes: number; billableMinutes: number }> {
    const where = { ...this.live(orgId), startedAt: { gte: from, lte: to } };
    const [all, billable] = await Promise.all([
      this.prisma.timeEntry.aggregate({ where, _sum: { minutes: true } }),
      this.prisma.timeEntry.aggregate({ where: { ...where, billable: true }, _sum: { minutes: true } }),
    ]);
    return { totalMinutes: all._sum.minutes ?? 0, billableMinutes: billable._sum.minutes ?? 0 };
  }

  // ----- Analytics: sales funnel / lead-source ROI --------------------------

  private leadCohort(orgId: string, range: DateRange, filters: { source?: LeadSource; ownerId?: string } = {}): Prisma.LeadWhereInput {
    return {
      ...this.live(orgId),
      createdAt: { gte: range.from, lte: range.to },
      ...(filters.source ? { source: filters.source } : {}),
      ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
    };
  }

  async funnelStatusCounts(orgId: string, range: DateRange, filters: { source?: LeadSource; ownerId?: string }): Promise<{ status: LeadStatus; count: number }[]> {
    const rows = await this.prisma.lead.groupBy({ by: ['status'], where: this.leadCohort(orgId, range, filters), _count: { _all: true } });
    return rows.map((r) => ({ status: r.status, count: r._count._all }));
  }

  /** status_change activities of the cohort's LOST leads, to find how far each got before being lost. */
  lostLeadStatusHistory(orgId: string, range: DateRange, filters: { source?: LeadSource; ownerId?: string }): Promise<LeadStatusHistoryRow[]> {
    return this.prisma.leadActivity.findMany({
      where: { ...this.live(orgId), type: 'status_change', lead: { ...this.leadCohort(orgId, range, filters), status: 'lost' } },
      select: { leadId: true, metadata: true },
    });
  }

  /** Live pipelines with all their live stages (won / lost stages included). */
  funnelPipelines(orgId: string): Promise<FunnelPipelineRow[]> {
    return this.prisma.pipeline.findMany({
      where: this.live(orgId),
      select: {
        id: true,
        name: true,
        isDefault: true,
        createdAt: true,
        stages: { where: this.live(orgId), select: { id: true, name: true, position: true, isWon: true, isLost: true } },
      },
    });
  }

  /** Deals created in the range grouped by pipeline / stage / status (`source` filters on the originating lead). */
  async dealsForFunnel(orgId: string, range: DateRange, filters: { source?: LeadSource; ownerId?: string }): Promise<FunnelDealRow[]> {
    const rows = await this.prisma.deal.groupBy({
      by: ['pipelineId', 'stageId', 'status'],
      where: {
        ...this.live(orgId),
        createdAt: { gte: range.from, lte: range.to },
        ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
        ...(filters.source ? { lead: { ...this.live(orgId), source: filters.source } } : {}),
      },
      _count: { _all: true },
      _sum: { valueInr: true },
    });
    return rows.map((r) => ({ pipelineId: r.pipelineId, stageId: r.stageId, status: r.status, count: r._count._all, value: r._sum.valueInr ?? new Prisma.Decimal(0) }));
  }

  leadsForSourceRoi(orgId: string, range: DateRange): Promise<{ id: string; source: LeadSource; status: LeadStatus; convertedClientId: string | null }[]> {
    return this.prisma.lead.findMany({
      where: this.leadCohort(orgId, range),
      select: { id: true, source: true, status: true, convertedClientId: true },
    });
  }

  async wonDealValueByLead(orgId: string, leadIds: readonly string[]): Promise<Map<string, Prisma.Decimal>> {
    if (!leadIds.length) return new Map();
    const rows = await this.prisma.deal.groupBy({
      by: ['leadId'],
      where: { ...this.live(orgId), status: 'won', leadId: { in: [...leadIds] } },
      _sum: { valueInr: true },
    });
    return new Map(rows.flatMap((r) => (r.leadId ? [[r.leadId, r._sum.valueInr ?? new Prisma.Decimal(0)] as const] : [])));
  }

  // ----- Analytics: invoiced revenue ----------------------------------------

  private revenueInvoices(orgId: string, range?: DateRange): Prisma.InvoiceWhereInput {
    return { ...this.live(orgId), status: { in: REVENUE_INVOICE_STATUSES }, ...(range ? { issueDate: { gte: range.from, lte: range.to } } : {}) };
  }

  private toInvoicedTotals(sum: { total: Prisma.Decimal | null; taxTotal: Prisma.Decimal | null; amountPaid: Prisma.Decimal | null }, count: number): InvoicedTotals {
    const gross = sum.total ?? new Prisma.Decimal(0);
    return { invoiced: gross.sub(sum.taxTotal ?? 0), gross, collected: sum.amountPaid ?? new Prisma.Decimal(0), count };
  }

  /** Per client: issued invoice totals (ex-GST = total - taxTotal), optionally limited to `clientIds` and an issue-date range. */
  async invoicedByClient(orgId: string, clientIds?: readonly string[], range?: DateRange): Promise<Map<string, InvoicedTotals>> {
    if (clientIds && !clientIds.length) return new Map();
    const rows = await this.prisma.invoice.groupBy({
      by: ['clientId'],
      where: { ...this.revenueInvoices(orgId, range), ...(clientIds ? { clientId: { in: [...clientIds] } } : {}) },
      _sum: { total: true, taxTotal: true, amountPaid: true },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.clientId, this.toInvoicedTotals(r._sum, r._count._all)]));
  }

  async invoicedByProject(orgId: string, range?: DateRange): Promise<Map<string, InvoicedTotals>> {
    const rows = await this.prisma.invoice.groupBy({
      by: ['projectId'],
      where: { ...this.revenueInvoices(orgId, range), projectId: { not: null } },
      _sum: { total: true, taxTotal: true, amountPaid: true },
      _count: { _all: true },
    });
    return new Map(rows.flatMap((r) => (r.projectId ? [[r.projectId, this.toInvoicedTotals(r._sum, r._count._all)] as const] : [])));
  }

  /** Issued invoice line items in the range, grouped by service (ex-GST `taxableAmount` and gross `total`). */
  async invoiceItemRevenueByService(orgId: string, range: DateRange): Promise<ServiceRevenueRow[]> {
    const rows = await this.prisma.invoiceItem.groupBy({
      by: ['serviceId'],
      where: { ...this.live(orgId), invoice: this.revenueInvoices(orgId, range) },
      _sum: { taxableAmount: true, total: true },
      _count: { _all: true },
    });
    return rows.map((r) => ({
      serviceId: r.serviceId,
      revenue: r._sum.taxableAmount ?? new Prisma.Decimal(0),
      gross: r._sum.total ?? new Prisma.Decimal(0),
      lineItems: r._count._all,
    }));
  }

  /** Deals won in the range grouped by the deal's service type. */
  async wonDealsByServiceType(orgId: string, range: DateRange): Promise<{ serviceType: string | null; count: number; value: Prisma.Decimal }[]> {
    const rows = await this.prisma.deal.groupBy({
      by: ['serviceType'],
      where: { ...this.live(orgId), status: 'won', wonAt: { gte: range.from, lte: range.to } },
      _count: { _all: true },
      _sum: { valueInr: true },
    });
    return rows.map((r) => ({ serviceType: r.serviceType, count: r._count._all, value: r._sum.valueInr ?? new Prisma.Decimal(0) }));
  }

  /** Per client: won deal count and value (optionally only deals won in the range). */
  async wonDealsByClient(orgId: string, range?: DateRange): Promise<Map<string, { count: number; value: Prisma.Decimal }>> {
    const rows = await this.prisma.deal.groupBy({
      by: ['clientId'],
      where: { ...this.live(orgId), status: 'won', clientId: { not: null }, ...(range ? { wonAt: { gte: range.from, lte: range.to } } : {}) },
      _count: { _all: true },
      _sum: { valueInr: true },
    });
    return new Map(rows.flatMap((r) => (r.clientId ? [[r.clientId, { count: r._count._all, value: r._sum.valueInr ?? new Prisma.Decimal(0) }] as const] : [])));
  }

  /** Service names for revenue rows. Deliberately includes soft-deleted services: historic revenue still belongs to them. */
  async servicesByIds(orgId: string, ids: readonly string[]): Promise<ServiceInfo[]> {
    if (!ids.length) return [];
    return this.prisma.service.findMany({ where: { organizationId: orgId, id: { in: [...ids] } }, select: { id: true, name: true, type: true } });
  }

  // ----- Analytics: utilization ---------------------------------------------

  /** One row per task completed in the range (due date kept for on-time adherence). */
  async completedTasksByAssignee(orgId: string, range: DateRange): Promise<{ assigneeId: string; dueDate: Date | null; completedAt: Date | null }[]> {
    const rows = await this.prisma.task.findMany({
      where: { ...this.live(orgId), assigneeId: { not: null }, status: 'done', completedAt: { gte: range.from, lte: range.to } },
      select: { assigneeId: true, dueDate: true, completedAt: true },
    });
    return rows.flatMap((r) => (r.assigneeId ? [{ assigneeId: r.assigneeId, dueDate: r.dueDate, completedAt: r.completedAt }] : []));
  }

  /** Sum of `estimateHours` over each assignee's open tasks. */
  async openTaskEstimatesByAssignee(orgId: string): Promise<{ assigneeId: string; hours: number }[]> {
    const rows = await this.prisma.task.groupBy({
      by: ['assigneeId'],
      where: { ...this.live(orgId), assigneeId: { not: null }, status: { not: 'done' } },
      _sum: { estimateHours: true },
    });
    return rows.flatMap((r) => (r.assigneeId ? [{ assigneeId: r.assigneeId, hours: r._sum.estimateHours?.toNumber() ?? 0 }] : []));
  }

  /** Live project memberships per user on projects that are not completed / cancelled. */
  async activeProjectCountsByMember(orgId: string): Promise<{ userId: string; count: number }[]> {
    const rows = await this.prisma.projectMember.groupBy({
      by: ['userId'],
      where: { ...this.live(orgId), project: { ...this.live(orgId), status: { notIn: ['completed', 'cancelled'] } } },
      _count: { _all: true },
    });
    return rows.map((r) => ({ userId: r.userId, count: r._count._all }));
  }

  async openTasksByAssigneeAndStatus(orgId: string): Promise<{ assigneeId: string; status: TaskStatus; count: number }[]> {
    const rows = await this.prisma.task.groupBy({
      by: ['assigneeId', 'status'],
      where: { ...this.live(orgId), assigneeId: { not: null }, status: { not: 'done' } },
      _count: { _all: true },
    });
    return rows.flatMap((r) => (r.assigneeId ? [{ assigneeId: r.assigneeId, status: r.status, count: r._count._all }] : []));
  }

  /** Open tasks whose due date fell inside [from, until). */
  async overdueTasksByAssignee(orgId: string, from: Date, until: Date): Promise<{ assigneeId: string; count: number }[]> {
    if (until.getTime() <= from.getTime()) return [];
    const rows = await this.prisma.task.groupBy({
      by: ['assigneeId'],
      where: { ...this.live(orgId), assigneeId: { not: null }, status: { not: 'done' }, dueDate: { gte: from, lt: until } },
      _count: { _all: true },
    });
    return rows.flatMap((r) => (r.assigneeId ? [{ assigneeId: r.assigneeId, count: r._count._all }] : []));
  }

  async timeByUser(orgId: string, range: DateRange): Promise<{ userId: string; billable: boolean; minutes: number }[]> {
    const rows = await this.prisma.timeEntry.groupBy({
      by: ['userId', 'billable'],
      where: { ...this.live(orgId), startedAt: { gte: range.from, lte: range.to } },
      _sum: { minutes: true },
    });
    return rows.map((r) => ({ userId: r.userId, billable: r.billable, minutes: r._sum.minutes ?? 0 }));
  }

  /** Staff users of this org (portal users excluded) for the given ids. */
  async staffUsersByIds(orgId: string, ids: readonly string[]): Promise<UserRefRow[]> {
    if (!ids.length) return [];
    return this.prisma.user.findMany({ where: { organizationId: orgId, id: { in: [...ids] }, isPortalUser: false }, select: USER_REF_SELECT });
  }

  // ----- Analytics: project profitability -----------------------------------

  projectsForProfitability(orgId: string) {
    return this.prisma.project.findMany({
      where: this.live(orgId),
      select: { id: true, name: true, code: true, status: true, budget: true, client: { select: { id: true, name: true } } },
    });
  }

  async timeByProjectAndRate(orgId: string, range?: DateRange): Promise<{ projectId: string; billable: boolean; hourlyRate: Prisma.Decimal | null; minutes: number }[]> {
    const rows = await this.prisma.timeEntry.groupBy({
      by: ['projectId', 'billable', 'hourlyRate'],
      where: { ...this.live(orgId), projectId: { not: null }, ...(range ? { startedAt: { gte: range.from, lte: range.to } } : {}) },
      _sum: { minutes: true },
    });
    return rows.flatMap((r) => (r.projectId ? [{ projectId: r.projectId, billable: r.billable, hourlyRate: r.hourlyRate, minutes: r._sum.minutes ?? 0 }] : []));
  }

  async taskCountsByProjectAndStatus(orgId: string): Promise<{ projectId: string; status: TaskStatus; count: number }[]> {
    const rows = await this.prisma.task.groupBy({
      by: ['projectId', 'status'],
      where: { ...this.live(orgId), projectId: { not: null } },
      _count: { _all: true },
    });
    return rows.flatMap((r) => (r.projectId ? [{ projectId: r.projectId, status: r.status, count: r._count._all }] : []));
  }

  // ----- Analytics: client LTV / retention ----------------------------------

  /** Every non-prospect client (prospects have never been customers). */
  clientsForLifetime(orgId: string) {
    return this.prisma.client.findMany({
      where: { ...this.live(orgId), status: { not: 'prospect' } },
      select: { id: true, name: true, status: true, createdAt: true, churnedAt: true, updatedAt: true },
    });
  }

  // ----- Analytics: SLA -----------------------------------------------------

  /** Email / WhatsApp conversations opened in the range (call logs and notes have no response semantics). */
  conversationsForSla(orgId: string, range: DateRange) {
    return this.prisma.conversation.findMany({
      where: { ...this.live(orgId), channel: { in: ['email', 'whatsapp'] }, createdAt: { gte: range.from, lte: range.to } },
      select: { id: true, channel: true, status: true, createdAt: true, lastMessageAt: true, assignee: { select: USER_REF_SELECT } },
    });
  }

  /** Non-campaign messages of the given conversations; `at` is the provider send time when known. */
  async messagesForSla(orgId: string, conversationIds: readonly string[]): Promise<SlaMessageRow[]> {
    if (!conversationIds.length) return [];
    const rows = await this.prisma.message.findMany({
      where: { ...this.live(orgId), conversationId: { in: [...conversationIds] }, campaignId: null, status: { not: 'failed' } },
      select: { conversationId: true, direction: true, sentAt: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({ conversationId: r.conversationId, direction: r.direction, at: r.sentAt ?? r.createdAt }));
  }
}
