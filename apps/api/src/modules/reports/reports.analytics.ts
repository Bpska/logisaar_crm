import { Prisma } from '@prisma/client';
import type { LeadStatus } from '@prisma/client';
import type { UserRef } from '@logisaar/shared-types';
import { toUserRef } from '../../common/mapping/serialize';
import type { UserRefRow } from '../../common/mapping/serialize';
import type {
  ClientLtvReportDto,
  DealFunnelDto,
  LeadSourceRoiReportDto,
  ProjectProfitabilityReportDto,
  RetentionReportDto,
  RevenueByServiceReportDto,
  SalesFunnelReportDto,
  SlaReportDto,
  UtilizationReportDto,
} from './dto/reports.dto';
import { lastMonthKeys, monthKey, monthLabel } from './reports.aggregate';

/**
 * Pure builders for the analytics reports (funnel, ROI, revenue, utilization,
 * profitability, LTV, retention, SLA). The repository fetches rows; these shape them.
 */

const DAY_MS = 86_400_000;
const ZERO = (): Prisma.Decimal => new Prisma.Decimal(0);

/** Lead statuses in funnel order (`lost` is an exit, not a stage). */
export const FUNNEL_STAGES = ['new', 'contacted', 'qualified', 'proposal_sent', 'negotiation', 'won'] as const satisfies readonly LeadStatus[];
type FunnelStage = (typeof FUNNEL_STAGES)[number];

const stageIndex = (status: string): number => FUNNEL_STAGES.indexOf(status as FunnelStage);

/** Pure: `part / whole` as a percentage with one decimal (0 when whole is 0). */
export function percentage1(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.round((part / whole) * 1000) / 10;
}

/** Pure: Decimal share of a Decimal total as a one-decimal percentage. */
function decimalShare(part: Prisma.Decimal, whole: Prisma.Decimal): number {
  return whole.lte(0) ? 0 : part.div(whole).mul(1000).round().div(10).toNumber();
}

/** Pure: month keys (`YYYY-MM`) from `from` through `to` in the timezone, capped to the last `max`. */
export function monthKeysBetween(from: Date, to: Date, timeZone: string, max = 36): string[] {
  const toKey = monthKey(to, timeZone);
  const fromKey = monthKey(from, timeZone);
  const [fy, fm] = fromKey.split('-').map(Number) as [number, number];
  const [ty, tm] = toKey.split('-').map(Number) as [number, number];
  const span = ty * 12 + tm - (fy * 12 + fm) + 1;
  return lastMonthKeys(to, Math.max(1, Math.min(max, span)), timeZone);
}

// ----- 1. Sales funnel ------------------------------------------------------

export interface LeadStatusHistoryRow {
  leadId: string;
  metadata: Prisma.JsonValue;
}

/**
 * Pure: cumulative "reached stage" funnel for a cohort of leads. A lead counts as having
 * reached every stage up to its current status; lost leads reach the furthest stage seen in
 * their status_change history (`new` when none). Skipped stages count as reached (approximation).
 */
export function buildSalesFunnel(
  statusCounts: readonly { status: string; count: number }[],
  lostHistory: readonly LeadStatusHistoryRow[],
): Omit<SalesFunnelReportDto, 'range' | 'deals'> {
  const reached = FUNNEL_STAGES.map(() => 0);
  const current = FUNNEL_STAGES.map(() => 0);
  const lostAt = FUNNEL_STAGES.map(() => 0);
  const bump = (arr: number[], upTo: number, by: number) => {
    for (let i = 0; i <= upTo; i++) arr[i] = (arr[i] ?? 0) + by;
  };

  let lost = 0;
  for (const s of statusCounts) {
    if (s.status === 'lost') {
      lost += s.count;
      continue;
    }
    const idx = stageIndex(s.status);
    if (idx < 0) continue;
    current[idx] = (current[idx] ?? 0) + s.count;
    bump(reached, idx, s.count);
  }

  const furthest = new Map<string, number>();
  for (const h of lostHistory) {
    const meta = (h.metadata && typeof h.metadata === 'object' && !Array.isArray(h.metadata) ? h.metadata : {}) as Record<string, unknown>;
    const idx = Math.max(stageIndex(String(meta.from ?? '')), stageIndex(String(meta.to ?? '')));
    furthest.set(h.leadId, Math.max(furthest.get(h.leadId) ?? 0, idx));
  }
  // Lost leads without history reached `new` only.
  const lostWithHistory = [...furthest.values()];
  const lostWithout = Math.max(0, lost - lostWithHistory.length);
  for (const idx of lostWithHistory) {
    const at = Math.max(0, idx);
    bump(reached, at, 1);
    lostAt[at] = (lostAt[at] ?? 0) + 1;
  }
  bump(reached, 0, lostWithout);
  lostAt[0] = (lostAt[0] ?? 0) + lostWithout;

  const created = reached[0] ?? 0;
  const won = current[FUNNEL_STAGES.length - 1] ?? 0;
  return {
    totals: { created, won, lost, open: created - won - lost, overallConversionPercent: percentage1(won, created) },
    stages: FUNNEL_STAGES.map((stage, i) => {
      const prev = i === 0 ? created : (reached[i - 1] ?? 0);
      const here = reached[i] ?? 0;
      return {
        stage,
        reached: here,
        current: current[i] ?? 0,
        lostAtStage: lostAt[i] ?? 0,
        conversionFromPreviousPercent: i === 0 ? (created > 0 ? 100 : 0) : percentage1(here, prev),
        conversionFromStartPercent: percentage1(here, created),
        dropOff: i === 0 ? 0 : prev - here,
      };
    }),
  };
}

export interface FunnelPipelineRow {
  id: string;
  name: string;
  isDefault: boolean;
  createdAt: Date;
  stages: { id: string; name: string; position: number; isWon: boolean; isLost: boolean }[];
}

export interface FunnelDealRow {
  pipelineId: string;
  stageId: string;
  status: string;
  count: number;
  value: Prisma.Decimal;
}

/**
 * Pure: deal funnel per pipeline for deals created in the range. There is no stage-change
 * history for deals, so "reached" is inferred from the current stage: an open or lost deal
 * reached every stage up to its current one (a deal sitting in a lost stage only counts for the
 * first stage), and a won deal reached every non-lost stage.
 */
export function buildDealFunnel(pipelines: readonly FunnelPipelineRow[], deals: readonly FunnelDealRow[]): DealFunnelDto {
  const ordered = [...pipelines].sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt.getTime() - b.createdAt.getTime());
  const totals = { created: 0, open: 0, won: 0, lost: 0, createdValue: ZERO(), wonValue: ZERO() };
  for (const d of deals) {
    totals.created += d.count;
    totals.createdValue = totals.createdValue.add(d.value);
    if (d.status === 'won') {
      totals.won += d.count;
      totals.wonValue = totals.wonValue.add(d.value);
    } else if (d.status === 'lost') totals.lost += d.count;
    else totals.open += d.count;
  }

  const out = ordered.map((p) => {
    const stages = p.stages.filter((s) => !s.isLost).sort((a, b) => a.position - b.position);
    const indexOf = new Map(stages.map((s, i) => [s.id, i]));
    const lostStages = new Set(p.stages.filter((s) => s.isLost).map((s) => s.id));
    const current = stages.map(() => ({ count: 0, value: ZERO() }));
    const reached = stages.map(() => 0);
    let total = 0;
    for (const d of deals) {
      if (d.pipelineId !== p.id) continue;
      total += d.count;
      let upTo: number;
      if (d.status === 'won') upTo = stages.length - 1;
      else if (lostStages.has(d.stageId)) upTo = 0;
      else upTo = indexOf.get(d.stageId) ?? 0;
      for (let i = 0; i <= upTo && i < reached.length; i++) reached[i] = (reached[i] ?? 0) + d.count;
      const at = indexOf.get(d.stageId);
      // `current` = deals still live in the stage; lost deals left in an open stage are not "in" it.
      const slot = at === undefined || d.status === 'lost' ? undefined : current[at];
      if (slot) {
        slot.count += d.count;
        slot.value = slot.value.add(d.value);
      }
    }
    return {
      id: p.id,
      name: p.name,
      isDefault: p.isDefault,
      deals: total,
      stages: stages.map((s, i) => ({
        stageId: s.id,
        name: s.name,
        position: s.position,
        isWon: s.isWon,
        current: current[i]?.count ?? 0,
        currentValueInr: (current[i]?.value ?? ZERO()).toFixed(2),
        reached: reached[i] ?? 0,
        conversionFromPreviousPercent: i === 0 ? (total > 0 ? 100 : 0) : percentage1(reached[i] ?? 0, reached[i - 1] ?? 0),
      })),
    };
  });

  return {
    totals: {
      created: totals.created,
      open: totals.open,
      won: totals.won,
      lost: totals.lost,
      winRatePercent: percentage1(totals.won, totals.won + totals.lost),
      createdValueInr: totals.createdValue.toFixed(2),
      wonValueInr: totals.wonValue.toFixed(2),
    },
    pipelines: out,
  };
}

// ----- 2. Lead-source ROI ---------------------------------------------------

export interface SourceLeadRow {
  id: string;
  source: string;
  status: string;
  convertedClientId: string | null;
}

/**
 * Pure: per-source lead volume, conversion and attributed revenue. There is no marketing-cost
 * field anywhere in the schema, so "ROI" is conversion + attributed revenue, not return on spend.
 */
export function buildLeadSourceRoi(
  leads: readonly SourceLeadRow[],
  wonDealValueByLead: ReadonlyMap<string, Prisma.Decimal>,
  invoicedByClient: ReadonlyMap<string, Pick<InvoicedTotals, 'invoiced' | 'collected'>>,
): Omit<LeadSourceRoiReportDto, 'range'> {
  type Acc = { leads: number; won: number; lost: number; converted: number; dealValue: Prisma.Decimal; invoiced: Prisma.Decimal; collected: Prisma.Decimal };
  const bySource = new Map<string, Acc>();
  for (const l of leads) {
    const e = bySource.get(l.source) ?? { leads: 0, won: 0, lost: 0, converted: 0, dealValue: ZERO(), invoiced: ZERO(), collected: ZERO() };
    e.leads += 1;
    if (l.status === 'won') e.won += 1;
    if (l.status === 'lost') e.lost += 1;
    if (l.convertedClientId) {
      e.converted += 1;
      const inv = invoicedByClient.get(l.convertedClientId);
      if (inv) {
        e.invoiced = e.invoiced.add(inv.invoiced);
        e.collected = e.collected.add(inv.collected);
      }
    }
    e.dealValue = e.dealValue.add(wonDealValueByLead.get(l.id) ?? 0);
    bySource.set(l.source, e);
  }

  const sources = [...bySource.entries()]
    .map(([source, e]) => ({
      source,
      leads: e.leads,
      convertedToClient: e.converted,
      won: e.won,
      lost: e.lost,
      conversionRatePercent: percentage1(e.converted, e.leads),
      winRatePercent: percentage1(e.won, e.won + e.lost),
      wonDealValueInr: e.dealValue.toFixed(2),
      invoicedRevenueInr: e.invoiced.toFixed(2),
      collectedRevenueInr: e.collected.toFixed(2),
      revenuePerLeadInr: (e.leads > 0 ? e.invoiced.div(e.leads) : ZERO()).toFixed(2),
    }))
    .sort((a, b) => Number(b.invoicedRevenueInr) - Number(a.invoicedRevenueInr) || b.leads - a.leads || a.source.localeCompare(b.source));

  const totalLeads = leads.length;
  const converted = sources.reduce((n, s) => n + s.convertedToClient, 0);
  return {
    totals: {
      leads: totalLeads,
      convertedToClient: converted,
      conversionRatePercent: percentage1(converted, totalLeads),
      wonDealValueInr: sources.reduce((n, s) => n.add(s.wonDealValueInr), ZERO()).toFixed(2),
      invoicedRevenueInr: sources.reduce((n, s) => n.add(s.invoicedRevenueInr), ZERO()).toFixed(2),
      collectedRevenueInr: sources.reduce((n, s) => n.add(s.collectedRevenueInr), ZERO()).toFixed(2),
    },
    sources,
  };
}

// ----- 3. Revenue by service ------------------------------------------------

export interface ServiceRevenueRow {
  serviceId: string | null;
  revenue: Prisma.Decimal;
  gross: Prisma.Decimal;
  lineItems: number;
}

export interface ServiceInfo {
  id: string;
  name: string;
  type: string;
}

/**
 * Pure: line-item revenue (ex-GST `taxableAmount`) grouped by service and by service type, plus
 * won-deal value by the deal's `serviceType`. Invoice items carry `serviceId` but no ServicePackage
 * link, so packages are reported through their parent service.
 */
export function buildRevenueByService(
  rows: readonly ServiceRevenueRow[],
  services: readonly ServiceInfo[],
  wonDeals: readonly { serviceType: string | null; count: number; value: Prisma.Decimal }[] = [],
): Omit<RevenueByServiceReportDto, 'range'> {
  const info = new Map(services.map((s) => [s.id, s]));
  const total = rows.reduce((n, r) => n.add(r.revenue), ZERO());
  const gross = rows.reduce((n, r) => n.add(r.gross), ZERO());

  const byService = rows
    .map((r) => {
      const s = r.serviceId ? info.get(r.serviceId) : undefined;
      return {
        serviceId: r.serviceId,
        name: s?.name ?? (r.serviceId ? 'Unknown service' : 'Unassigned'),
        type: s?.type ?? null,
        revenueInr: r.revenue.toFixed(2),
        grossInr: r.gross.toFixed(2),
        lineItems: r.lineItems,
        sharePercent: decimalShare(r.revenue, total),
        _rev: r.revenue,
      };
    })
    .sort((a, b) => b._rev.comparedTo(a._rev) || a.name.localeCompare(b.name));

  const types = new Map<string, Prisma.Decimal>();
  for (const s of byService) {
    const key = s.type ?? 'unassigned';
    types.set(key, (types.get(key) ?? ZERO()).add(s._rev));
  }

  return {
    totals: { revenueInr: total.toFixed(2), grossInr: gross.toFixed(2), lineItems: rows.reduce((n, r) => n + r.lineItems, 0) },
    byService: byService.map(({ _rev: _unused, ...rest }) => rest),
    byType: [...types.entries()]
      .sort((a, b) => b[1].comparedTo(a[1]) || a[0].localeCompare(b[0]))
      .map(([type, v]) => ({ type, revenueInr: v.toFixed(2), sharePercent: decimalShare(v, total) })),
    wonDealsByServiceType: wonDealsByType(wonDeals),
  };
}

function wonDealsByType(rows: readonly { serviceType: string | null; count: number; value: Prisma.Decimal }[]) {
  const byType = new Map<string, { deals: number; value: Prisma.Decimal }>();
  for (const r of rows) {
    const key = r.serviceType ?? 'unassigned';
    const e = byType.get(key) ?? { deals: 0, value: ZERO() };
    e.deals += r.count;
    e.value = e.value.add(r.value);
    byType.set(key, e);
  }
  const total = [...byType.values()].reduce((n, e) => n.add(e.value), ZERO());
  return [...byType.entries()]
    .sort((a, b) => b[1].value.comparedTo(a[1].value) || a[0].localeCompare(b[0]))
    .map(([type, e]) => ({ type, deals: e.deals, valueInr: e.value.toFixed(2), sharePercent: decimalShare(e.value, total) }));
}

// ----- 4. Team utilization --------------------------------------------------

export interface UtilizationInputs {
  /** One row per task completed in the range. */
  completed: readonly { assigneeId: string; dueDate: Date | null; completedAt: Date | null }[];
  open: readonly { assigneeId: string; status: string; count: number }[];
  overdue: readonly { assigneeId: string; count: number }[];
  time: readonly { userId: string; billable: boolean; minutes: number }[];
  /** Open (not done) task estimate hours per assignee. */
  estimates?: readonly { assigneeId: string; hours: number }[];
  /** Active (not completed / cancelled) projects each user is a member of. */
  projects?: readonly { userId: string; count: number }[];
  users: readonly UserRefRow[];
  capacity: { hoursPerWeek: number; workingDays: number };
}

/** Pure: Mon-Fri days in [from, to] (calendar days in UTC), at least 0. */
export function workingDaysBetween(from: Date, to: Date): number {
  if (to.getTime() < from.getTime()) return 0;
  const start = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate());
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  let days = 0;
  for (let t = start; t <= end; t += DAY_MS) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) days += 1;
  }
  return days;
}

/**
 * Pure: per-user task throughput, due-date adherence, logged time and utilization against a
 * nominal capacity. There is no capacity / working-hours field on users, so capacity is
 * `hoursPerWeek / 5` per Mon-Fri day in the range (no holidays or leave). Open-status counts,
 * open estimates and project memberships are a current snapshot, not range-bound.
 */
export function buildUtilization(input: UtilizationInputs): Omit<UtilizationReportDto, 'range'> {
  type Row = { completed: number; onTime: number; late: number; inProgress: number; todo: number; blocked: number; overdue: number; logged: number; billable: number; estimate: number; projects: number };
  const rows = new Map<string, Row>();
  const row = (id: string): Row => {
    let r = rows.get(id);
    if (!r) {
      r = { completed: 0, onTime: 0, late: 0, inProgress: 0, todo: 0, blocked: 0, overdue: 0, logged: 0, billable: 0, estimate: 0, projects: 0 };
      rows.set(id, r);
    }
    return r;
  };
  for (const c of input.completed) {
    const r = row(c.assigneeId);
    r.completed += 1;
    if (c.dueDate && c.completedAt) {
      if (c.completedAt.getTime() <= c.dueDate.getTime()) r.onTime += 1;
      else r.late += 1;
    }
  }
  for (const o of input.open) {
    const r = row(o.assigneeId);
    if (o.status === 'in_progress' || o.status === 'in_review') r.inProgress += o.count;
    else if (o.status === 'blocked') r.blocked += o.count;
    else r.todo += o.count;
  }
  for (const o of input.overdue) row(o.assigneeId).overdue += o.count;
  for (const t of input.time) {
    const r = row(t.userId);
    r.logged += t.minutes;
    if (t.billable) r.billable += t.minutes;
  }
  for (const e of input.estimates ?? []) row(e.assigneeId).estimate += e.hours;
  for (const p of input.projects ?? []) row(p.userId).projects += p.count;

  const capacityMinutes = Math.round((input.capacity.hoursPerWeek / 5) * input.capacity.workingDays * 60);
  const users = new Map(input.users.map((u) => [u.id, u]));
  const members = [...rows.entries()]
    .flatMap(([id, r]) => {
      const user = users.get(id);
      // Portal / foreign users are not in `users` (repository filters to staff of this org).
      if (!user) return [];
      const open = r.inProgress + r.todo + r.blocked;
      return [{
        user: toUserRef(user) as UserRef,
        completed: r.completed,
        inProgress: r.inProgress,
        todo: r.todo,
        blocked: r.blocked,
        open,
        overdue: r.overdue,
        completionRatePercent: percentage1(r.completed, r.completed + open),
        completedOnTime: r.onTime,
        completedLate: r.late,
        onTimePercent: percentage1(r.onTime, r.onTime + r.late),
        activeProjects: r.projects,
        openEstimateHours: Math.round(r.estimate * 100) / 100,
        loggedMinutes: r.logged,
        billableMinutes: r.billable,
        billablePercent: percentage1(r.billable, r.logged),
        capacityMinutes,
        utilizationPercent: percentage1(r.logged, capacityMinutes),
      }];
    })
    .sort((a, b) => b.completed - a.completed || b.loggedMinutes - a.loggedMinutes || a.user.name.localeCompare(b.user.name));

  const sum = (k: 'completed' | 'inProgress' | 'todo' | 'blocked' | 'open' | 'overdue' | 'loggedMinutes' | 'billableMinutes' | 'completedOnTime' | 'completedLate') =>
    members.reduce((n, m) => n + m[k], 0);
  const totalCapacity = capacityMinutes * members.length;
  return {
    totals: {
      members: members.length,
      completed: sum('completed'),
      inProgress: sum('inProgress'),
      todo: sum('todo'),
      blocked: sum('blocked'),
      open: sum('open'),
      overdue: sum('overdue'),
      loggedMinutes: sum('loggedMinutes'),
      billableMinutes: sum('billableMinutes'),
      billablePercent: percentage1(sum('billableMinutes'), sum('loggedMinutes')),
      capacityMinutes: totalCapacity,
      utilizationPercent: percentage1(sum('loggedMinutes'), totalCapacity),
      onTimePercent: percentage1(sum('completedOnTime'), sum('completedOnTime') + sum('completedLate')),
    },
    capacity: { hoursPerWeek: input.capacity.hoursPerWeek, workingDays: input.capacity.workingDays, minutesPerMember: capacityMinutes },
    members,
  };
}

// ----- 5. Project profitability ---------------------------------------------

export interface ProfitabilityProjectRow {
  id: string;
  name: string;
  code: string | null;
  status: string;
  budget: Prisma.Decimal | null;
  client: { id: string; name: string } | null;
}

export interface InvoicedTotals {
  invoiced: Prisma.Decimal;
  gross: Prisma.Decimal;
  collected: Prisma.Decimal;
  count: number;
}

/** Default blended internal cost per logged hour (INR) when the caller gives none. */
export const DEFAULT_HOURLY_COST_INR = 500;

/** Pure: margin as a one-decimal percentage of revenue (null when there is no revenue). */
function marginPercent(margin: Prisma.Decimal, revenue: Prisma.Decimal): number | null {
  return revenue.lte(0) ? null : margin.div(revenue).mul(1000).round().div(10).toNumber();
}

/**
 * Pure: per-project revenue vs effort and estimated margin. The schema has no internal cost rate
 * (TimeEntry.hourlyRate is a BILLING rate; Project.budget is the client-facing budget), so
 * estimated cost = logged hours x `hourlyCost` (a caller-supplied blended rate) and
 * margin = ex-GST invoiced revenue - estimated cost. Non-labour costs are not modelled.
 */
export function buildProjectProfitability(
  projects: readonly ProfitabilityProjectRow[],
  invoiced: ReadonlyMap<string, InvoicedTotals>,
  time: readonly { projectId: string; billable: boolean; hourlyRate: Prisma.Decimal | null; minutes: number }[],
  tasks: readonly { projectId: string; status: string; count: number }[],
  hourlyCost: Prisma.Decimal = new Prisma.Decimal(DEFAULT_HOURLY_COST_INR),
): Omit<ProjectProfitabilityReportDto, 'range'> {
  const effort = new Map<string, { logged: number; billable: number; value: Prisma.Decimal }>();
  for (const t of time) {
    const e = effort.get(t.projectId) ?? { logged: 0, billable: 0, value: ZERO() };
    e.logged += t.minutes;
    if (t.billable) {
      e.billable += t.minutes;
      if (t.hourlyRate) e.value = e.value.add(t.hourlyRate.mul(t.minutes).div(60));
    }
    effort.set(t.projectId, e);
  }
  const taskTotals = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    const e = taskTotals.get(t.projectId) ?? { total: 0, done: 0 };
    e.total += t.count;
    if (t.status === 'done') e.done += t.count;
    taskTotals.set(t.projectId, e);
  }

  const rows = projects
    .map((p) => {
      const inv = invoiced.get(p.id);
      const eff = effort.get(p.id) ?? { logged: 0, billable: 0, value: ZERO() };
      const tk = taskTotals.get(p.id) ?? { total: 0, done: 0 };
      const revenue = inv?.invoiced ?? ZERO();
      const cost = hourlyCost.mul(eff.logged).div(60).toDecimalPlaces(2);
      const margin = revenue.sub(cost);
      return {
        id: p.id,
        name: p.name,
        code: p.code,
        status: p.status,
        client: p.client,
        budgetInr: p.budget ? p.budget.toFixed(2) : null,
        invoicedInr: revenue.toFixed(2),
        collectedInr: (inv?.collected ?? ZERO()).toFixed(2),
        invoiceCount: inv?.count ?? 0,
        loggedMinutes: eff.logged,
        billableMinutes: eff.billable,
        billableValueInr: eff.value.toFixed(2),
        revenuePerLoggedHourInr: eff.logged > 0 ? revenue.mul(60).div(eff.logged).toFixed(2) : null,
        budgetInvoicedPercent: p.budget && p.budget.gt(0) ? decimalShare(revenue, p.budget) : null,
        estimatedCostInr: cost.toFixed(2),
        marginInr: margin.toFixed(2),
        marginPercent: marginPercent(margin, revenue),
        tasks: { total: tk.total, done: tk.done },
        _rev: revenue,
        _cost: cost,
      };
    })
    .sort((a, b) => b._rev.comparedTo(a._rev) || b.loggedMinutes - a.loggedMinutes || a.name.localeCompare(b.name));

  const invoicedTotal = rows.reduce((n, r) => n.add(r._rev), ZERO());
  const logged = rows.reduce((n, r) => n + r.loggedMinutes, 0);
  const costTotal = rows.reduce((n, r) => n.add(r._cost), ZERO());
  return {
    assumptions: { hourlyCostInr: hourlyCost.toFixed(2), costBasis: 'logged_hours_x_hourly_cost' },
    totals: {
      projects: rows.length,
      invoicedInr: invoicedTotal.toFixed(2),
      collectedInr: rows.reduce((n, r) => n.add(r.collectedInr), ZERO()).toFixed(2),
      loggedMinutes: logged,
      billableValueInr: rows.reduce((n, r) => n.add(r.billableValueInr), ZERO()).toFixed(2),
      revenuePerLoggedHourInr: logged > 0 ? invoicedTotal.mul(60).div(logged).toFixed(2) : null,
      estimatedCostInr: costTotal.toFixed(2),
      marginInr: invoicedTotal.sub(costTotal).toFixed(2),
      marginPercent: marginPercent(invoicedTotal.sub(costTotal), invoicedTotal),
    },
    projects: rows.map(({ _rev: _unused, _cost: _unusedCost, ...rest }) => rest),
  };
}

// ----- 6. Client LTV --------------------------------------------------------

export interface LtvClientRow {
  id: string;
  name: string;
  status: string;
  createdAt: Date;
  churnedAt: Date | null;
}

/**
 * Pure: per-client invoiced revenue (ex-GST), collections, won-deal sizes and tenure
 * (created -> churnedAt or `asOf`). LTV is ex-GST issued revenue; `collectedInr` is what was paid.
 */
export function buildClientLtv(
  clients: readonly LtvClientRow[],
  invoiced: ReadonlyMap<string, InvoicedTotals>,
  asOf: Date,
  wonDeals: ReadonlyMap<string, { count: number; value: Prisma.Decimal }> = new Map(),
): Omit<ClientLtvReportDto, 'range'> {
  const now = asOf;
  const rows = clients
    .filter((c) => c.createdAt.getTime() <= now.getTime())
    .map((c) => {
      const inv = invoiced.get(c.id);
      const deals = wonDeals.get(c.id) ?? { count: 0, value: ZERO() };
      const end = c.churnedAt && c.churnedAt.getTime() < now.getTime() ? c.churnedAt : now;
      const tenureDays = Math.max(0, Math.floor((end.getTime() - c.createdAt.getTime()) / DAY_MS));
      const ltv = inv?.invoiced ?? ZERO();
      const months = Math.max(1, tenureDays / 30.4375);
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        createdAt: c.createdAt.toISOString(),
        tenureDays,
        invoicedInr: ltv.toFixed(2),
        grossInvoicedInr: (inv?.gross ?? ZERO()).toFixed(2),
        collectedInr: (inv?.collected ?? ZERO()).toFixed(2),
        invoiceCount: inv?.count ?? 0,
        avgMonthlyRevenueInr: ltv.div(months).toFixed(2),
        wonDeals: deals.count,
        wonDealValueInr: deals.value.toFixed(2),
        avgDealSizeInr: (deals.count > 0 ? deals.value.div(deals.count) : ZERO()).toFixed(2),
        _ltv: ltv,
        _deal: deals.value,
      };
    })
    .sort((a, b) => b._ltv.comparedTo(a._ltv) || b.tenureDays - a.tenureDays || a.name.localeCompare(b.name));

  const total = rows.reduce((n, r) => n.add(r._ltv), ZERO());
  const sorted = rows.map((r) => r._ltv).sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length === 0 ? ZERO() : sorted.length % 2 ? (sorted[mid] as Prisma.Decimal) : (sorted[mid - 1] as Prisma.Decimal).add(sorted[mid] as Prisma.Decimal).div(2);
  const dealCount = rows.reduce((n, r) => n + r.wonDeals, 0);
  const dealValue = rows.reduce((n, r) => n.add(r._deal), ZERO());
  return {
    asOf: now.toISOString(),
    summary: {
      clients: rows.length,
      totalInvoicedInr: total.toFixed(2),
      totalCollectedInr: rows.reduce((n, r) => n.add(r.collectedInr), ZERO()).toFixed(2),
      avgLtvInr: (rows.length ? total.div(rows.length) : ZERO()).toFixed(2),
      medianLtvInr: median.toFixed(2),
      avgTenureDays: rows.length ? Math.round(rows.reduce((n, r) => n + r.tenureDays, 0) / rows.length) : 0,
      wonDeals: dealCount,
      avgDealSizeInr: (dealCount > 0 ? dealValue.div(dealCount) : ZERO()).toFixed(2),
    },
    clients: rows.map(({ _ltv: _unused, _deal: _unusedDeal, ...rest }) => rest),
  };
}

// ----- 7. Retention / churn -------------------------------------------------

export interface RetentionClientRow {
  status: string;
  createdAt: Date;
  churnedAt: Date | null;
  updatedAt: Date;
}

/**
 * Pure: month-over-month active / new / churned client counts. Churn date is `churnedAt`, falling
 * back to `updatedAt` for churned clients without one; `paused` has no timestamp so counts as active.
 */
export function buildRetention(clients: readonly RetentionClientRow[], keys: readonly string[], timeZone: string): Omit<RetentionReportDto, 'range'> {
  const rows = clients.map((c) => {
    const churnAt = c.churnedAt ?? (c.status === 'churned' ? c.updatedAt : null);
    return { created: monthKey(c.createdAt, timeZone), churned: churnAt ? monthKey(churnAt, timeZone) : null };
  });
  // Active at the END of month `k`: created by then and not churned by then.
  const activeAtEnd = (k: string) => rows.filter((r) => r.created <= k && (r.churned === null || r.churned > k)).length;
  const prevKey = (k: string) => {
    const [y, m] = k.split('-').map(Number) as [number, number];
    const i = y * 12 + (m - 1) - 1;
    return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
  };

  const months = keys.map((k) => {
    const startActive = activeAtEnd(prevKey(k));
    const added = rows.filter((r) => r.created === k).length;
    const churned = rows.filter((r) => r.churned === k).length;
    // Clients both added and churned within the month count against the month's exposure too.
    const exposure = startActive + rows.filter((r) => r.created === k && r.churned === k).length;
    const churnRatePercent = percentage1(churned, exposure);
    return {
      month: monthLabel(k),
      key: k,
      startActive,
      new: added,
      churned,
      endActive: activeAtEnd(k),
      churnRatePercent,
      retentionRatePercent: exposure > 0 ? Math.round((100 - churnRatePercent) * 10) / 10 : 0,
    };
  });

  const totalChurned = months.reduce((n, m) => n + m.churned, 0);
  const withExposure = months.filter((m) => m.startActive > 0 || m.churned > 0);
  return {
    summary: {
      startActive: months[0]?.startActive ?? 0,
      endActive: months.at(-1)?.endActive ?? 0,
      totalNew: months.reduce((n, m) => n + m.new, 0),
      totalChurned,
      avgMonthlyChurnPercent: withExposure.length ? Math.round((withExposure.reduce((n, m) => n + m.churnRatePercent, 0) / withExposure.length) * 10) / 10 : 0,
      currentlyPaused: clients.filter((c) => c.status === 'paused').length,
    },
    months,
  };
}

// ----- 8. SLA / response time -----------------------------------------------

export interface SlaConversationRow {
  id: string;
  channel: string;
  status: string;
  assignee: UserRefRow | null;
  createdAt: Date;
  lastMessageAt: Date | null;
}

export interface SlaMessageRow {
  conversationId: string;
  direction: 'inbound' | 'outbound';
  at: Date;
}

interface ConversationTiming {
  firstResponseMin: number | null;
  replyMins: number[];
  resolutionMin: number | null;
  awaiting: boolean;
}

const minutesBetween = (a: Date, b: Date) => Math.max(0, (b.getTime() - a.getTime()) / 60_000);
const round1 = (n: number) => Math.round(n * 10) / 10;
const avg = (xs: readonly number[]) => (xs.length ? round1(xs.reduce((n, x) => n + x, 0) / xs.length) : null);
function median(xs: readonly number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return round1(s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2);
}

/** Pure: first-response, per-turn reply and resolution timings for one conversation's ordered messages. */
function timeConversation(c: SlaConversationRow, messages: readonly SlaMessageRow[]): ConversationTiming {
  let firstInbound: Date | null = null;
  let firstResponseMin: number | null = null;
  let pendingInbound: Date | null = null;
  const replyMins: number[] = [];
  let last: Date | null = null;
  for (const m of messages) {
    last = m.at;
    if (m.direction === 'inbound') {
      firstInbound ??= m.at;
      pendingInbound ??= m.at; // a burst of inbound messages is one customer turn
    } else if (pendingInbound) {
      const mins = minutesBetween(pendingInbound, m.at);
      replyMins.push(mins);
      if (firstResponseMin === null) firstResponseMin = mins;
      pendingInbound = null;
    }
  }
  const end = c.lastMessageAt ?? last;
  return {
    firstResponseMin,
    replyMins,
    resolutionMin: c.status === 'closed' && firstInbound && end ? minutesBetween(firstInbound, end) : null,
    awaiting: firstInbound !== null && firstResponseMin === null,
  };
}

function summarize(timings: readonly ConversationTiming[]) {
  const first = timings.flatMap((t) => (t.firstResponseMin === null ? [] : [t.firstResponseMin]));
  const resolution = timings.flatMap((t) => (t.resolutionMin === null ? [] : [t.resolutionMin]));
  return {
    conversations: timings.length,
    responded: first.length,
    awaitingFirstResponse: timings.filter((t) => t.awaiting).length,
    resolved: resolution.length,
    avgFirstResponseMinutes: avg(first),
    medianFirstResponseMinutes: median(first),
    avgReplyMinutes: avg(timings.flatMap((t) => t.replyMins)),
    avgResolutionMinutes: avg(resolution),
    medianResolutionMinutes: median(resolution),
  };
}

/**
 * Pure: SLA timings. Conversation has no closedAt, so resolution time for a closed thread is
 * first inbound message -> its last message (`lastMessageAt`), an approximation.
 */
export function buildSla(conversations: readonly SlaConversationRow[], messages: readonly SlaMessageRow[]): Omit<SlaReportDto, 'range'> {
  const byConversation = new Map<string, SlaMessageRow[]>();
  for (const m of messages) {
    const list = byConversation.get(m.conversationId) ?? [];
    list.push(m);
    byConversation.set(m.conversationId, list);
  }
  for (const list of byConversation.values()) list.sort((a, b) => a.at.getTime() - b.at.getTime());

  const timed = conversations.map((c) => ({ c, t: timeConversation(c, byConversation.get(c.id) ?? []) }));
  const group = <K>(key: (c: SlaConversationRow) => K) => {
    const m = new Map<K, ConversationTiming[]>();
    for (const { c, t } of timed) {
      const k = key(c);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return m;
  };

  const assignees = new Map(conversations.flatMap((c) => (c.assignee ? [[c.assignee.id, c.assignee] as const] : [])));
  return {
    overall: summarize(timed.map((x) => x.t)),
    byChannel: [...group((c) => c.channel).entries()]
      .map(([channel, ts]) => ({ channel, ...summarize(ts) }))
      .sort((a, b) => b.conversations - a.conversations || a.channel.localeCompare(b.channel)),
    byAssignee: [...group((c) => c.assignee?.id ?? null).entries()]
      .map(([id, ts]) => ({ assignee: id ? toUserRef(assignees.get(id)) : null, ...summarize(ts) }))
      .sort((a, b) => b.conversations - a.conversations || (a.assignee?.name ?? '').localeCompare(b.assignee?.name ?? '')),
  };
}
