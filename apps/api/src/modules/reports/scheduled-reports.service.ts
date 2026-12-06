import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Permission, PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { hasPermission } from '../../common/guards/permissions.guard';
import { jsonObject } from '../../common/mapping/serialize';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { PrincipalService } from '../auth/principal.service';
import { EmailProvider } from '../email/email-provider';
import { toScheduledReportDto } from './custom-reports.mapper';
import { CustomReportsService } from './custom-reports.service';
import type { ReportRangeQueryDto } from './dto/reports.dto';
import type {
  CreateScheduledReportDto,
  ListScheduledReportsQueryDto,
  ReportFrequencyValue,
  SchedulableReportType,
  ScheduledReportResponseDto,
  ScheduledReportRunResponseDto,
  UpdateScheduledReportDto,
} from './dto/scheduled-report.dto';
import { renderReport, reportToTables, tablesToHtml } from './report-export';
import type { RenderedReport, ReportFormatValue, ReportTable } from './report-export';
import { ReportsService } from './reports.service';
import { SCHEDULED_REPORT_SEARCH_FIELDS, SCHEDULED_REPORT_SORTABLE, ScheduledReportsRepository } from './scheduled-reports.repository';
import type { ScheduledReportRow } from './scheduled-reports.repository';

const DAY_MS = 86_400_000;
export const MAX_RANGE_DAYS = 1095;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type BuiltInType = Exclude<SchedulableReportType, 'custom'>;
type RangeQuery = Pick<ReportRangeQueryDto, 'from' | 'to'>;

interface BuiltInReport {
  title: string;
  /** Needed on top of reports:read (mirrors the route's @RequirePermissions). */
  permission?: Permission;
  /** Accepts `filters.rangeDays`. */
  ranged: boolean;
  run(reports: ReportsService, user: RequestUser, range: RangeQuery, now: Date): Promise<unknown>;
}

/** Report type → the ReportsService method behind the matching GET /reports/* endpoint. */
export const SCHEDULABLE_REPORTS: Readonly<Record<BuiltInType, BuiltInReport>> = {
  dashboard: { title: 'Dashboard', ranged: false, run: (r, u, _q, now) => r.dashboard(u, now) },
  sales: { title: 'Sales report', ranged: true, run: (r, u, q, now) => r.sales(u, q, now) },
  projects: { title: 'Projects report', ranged: true, run: (r, u, q, now) => r.projects(u, q, now) },
  invoices_ageing: { title: 'Invoice ageing', permission: 'invoices:read', ranged: false, run: (r, u, _q, now) => r.invoiceAgeing(u, now) },
  sales_funnel: { title: 'Sales funnel', ranged: true, run: (r, u, q, now) => r.salesFunnel(u, q, now) },
  lead_source_roi: { title: 'Lead source ROI', ranged: true, run: (r, u, q, now) => r.leadSourceRoi(u, q, now) },
  revenue_by_service: { title: 'Revenue by service', ranged: true, run: (r, u, q, now) => r.revenueByService(u, q, now) },
  utilization: { title: 'Team utilization', ranged: true, run: (r, u, q, now) => r.utilization(u, q, now) },
  project_profitability: { title: 'Project profitability', ranged: true, run: (r, u, q, now) => r.projectProfitability(u, q, now) },
  client_ltv: { title: 'Client lifetime value', ranged: true, run: (r, u, q, now) => r.clientLtv(u, q, now) },
  retention: { title: 'Client retention', ranged: true, run: (r, u, q, now) => r.retention(u, q, now) },
  sla: { title: 'Response-time SLA', ranged: true, run: (r, u, q, now) => r.sla(u, q, now) },
};

/** Pure: one period after `from` (UTC; monthly clamps to the month's last day, e.g. Jan 31 → Feb 28). */
export function addPeriod(frequency: ReportFrequencyValue, from: Date): Date {
  if (frequency === 'daily') return new Date(from.getTime() + DAY_MS);
  if (frequency === 'weekly') return new Date(from.getTime() + 7 * DAY_MS);
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

/**
 * Pure: the first slot of the schedule strictly after `now`, keeping the original time-of-day
 * cadence. A schedule that was down for a while sends ONE catch-up run, not one per missed period.
 */
export function nextRunAfter(frequency: ReportFrequencyValue, from: Date, now: Date): Date {
  let next = addPeriod(frequency, from);
  for (let i = 0; next.getTime() <= now.getTime() && i < 5000; i++) next = addPeriod(frequency, next);
  return next.getTime() > now.getTime() ? next : addPeriod(frequency, now);
}

/** Pure: validates `filters` for the report type and returns the normalized object to store (or null). */
export function normalizeFilters(reportType: SchedulableReportType, filters: Record<string, unknown> | null | undefined): Record<string, unknown> | null {
  const bad = (message: string) => new BadRequestException({ message, details: { field: 'filters' } });
  const input = filters ?? {};
  if (typeof input !== 'object' || Array.isArray(input)) throw bad('filters must be an object');
  const keys = Object.keys(input);
  if (reportType === 'custom') {
    const unknown = keys.filter((k) => k !== 'customReportId');
    if (unknown.length) throw bad(`Unknown filter(s) for a custom schedule: ${unknown.join(', ')}`);
    const id = input.customReportId;
    if (typeof id !== 'string' || !UUID_RE.test(id)) throw bad('filters.customReportId (uuid) is required for a custom schedule');
    return { customReportId: id };
  }
  const def = SCHEDULABLE_REPORTS[reportType];
  const allowed = def.ranged ? ['rangeDays'] : [];
  const unknown = keys.filter((k) => !allowed.includes(k));
  if (unknown.length) throw bad(`Unknown filter(s) for ${reportType}: ${unknown.join(', ')}`);
  if (input.rangeDays === undefined || input.rangeDays === null) return null;
  const n = input.rangeDays;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > MAX_RANGE_DAYS) throw bad(`filters.rangeDays must be an integer between 1 and ${MAX_RANGE_DAYS}`);
  return { rangeDays: n };
}

/** Pure: the `from`/`to` window a run uses (empty = the report's own default range). */
export function rangeFor(filters: Record<string, unknown> | null, now: Date): RangeQuery {
  const days = filters?.rangeDays;
  return typeof days === 'number' ? { from: new Date(now.getTime() - days * DAY_MS), to: now } : {};
}

const dedupeEmails = (emails: string[]): string[] => [...new Map(emails.map((e) => [e.trim().toLowerCase(), e.trim()])).values()];

/**
 * Scheduled email reports. A due schedule is claimed optimistically (ScheduledReportsRepository.claim),
 * generated AS ITS CREATOR (their current role, permissions and record scope, so a schedule can never
 * expose more than its creator can see), rendered to CSV / PDF and emailed to each recipient with the
 * file attached plus an HTML preview. "Run now" runs as the calling user.
 */
@Injectable()
export class ScheduledReportsService {
  private readonly logger = new Logger(ScheduledReportsService.name);

  constructor(
    private readonly schedules: ScheduledReportsRepository,
    private readonly reports: ReportsService,
    private readonly customReports: CustomReportsService,
    private readonly principals: PrincipalService,
    private readonly email: EmailProvider,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  private get from(): string {
    return this.config.get<string>('MAIL_FROM') ?? this.config.get<string>('SMTP_FROM') ?? 'Logisaar CRM <no-reply@logisaar.in>';
  }

  // ----- CRUD -----------------------------------------------------------------

  async list(user: RequestUser, query: ListScheduledReportsQueryDto): Promise<PaginatedResponse<ScheduledReportResponseDto>> {
    const and: Prisma.ScheduledReportWhereInput[] = [];
    const search = buildSearchWhere(query.q, SCHEDULED_REPORT_SEARCH_FIELDS);
    if (search) and.push(search);
    if (query.reportType) and.push({ reportType: query.reportType });
    const { rows, total } = await this.schedules.findPage(user.organizationId, {
      where: and.length ? { AND: and } : {},
      ...buildListArgs(query, { sortable: SCHEDULED_REPORT_SORTABLE, defaultSort: 'nextRunAt' }),
    });
    return paginate(rows.map(toScheduledReportDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ScheduledReportResponseDto> {
    return toScheduledReportDto(await this.schedules.findOneOrFail(user.organizationId, id));
  }

  async create(user: RequestUser, dto: CreateScheduledReportDto, now: Date = new Date()): Promise<ScheduledReportResponseDto> {
    const filters = normalizeFilters(dto.reportType, dto.filters);
    await this.assertCanRun(user, dto.reportType, filters);
    return this.tx.run(async (db) => {
      const row = await this.schedules.create(
        user.organizationId,
        {
          name: dto.name,
          reportType: dto.reportType,
          filters: (filters ?? undefined) as Prisma.InputJsonValue | undefined,
          recipients: dedupeEmails(dto.recipients),
          frequency: dto.frequency,
          format: dto.format ?? 'csv',
          nextRunAt: dto.nextRunAt ?? addPeriod(dto.frequency, now),
          createdById: user.id,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'scheduled_report.create', entityType: null, entityId: row.id, after: row }, db);
      return toScheduledReportDto(row);
    });
  }

  async update(user: RequestUser, id: string, dto: UpdateScheduledReportDto): Promise<ScheduledReportResponseDto> {
    const before = await this.schedules.findOneOrFail(user.organizationId, id);
    const reportType = (dto.reportType ?? before.reportType) as SchedulableReportType;
    const typeChanged = dto.reportType !== undefined && dto.reportType !== before.reportType;
    const rawFilters = dto.filters !== undefined ? dto.filters : typeChanged ? null : before.filters === null ? null : jsonObject(before.filters);
    const filters = normalizeFilters(reportType, rawFilters);
    if (dto.reportType !== undefined || dto.filters !== undefined) await this.assertCanRun(user, reportType, filters);
    return this.tx.run(async (db) => {
      const after = await this.schedules.update(
        user.organizationId,
        id,
        {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          reportType,
          filters: filters ? (filters as Prisma.InputJsonValue) : Prisma.DbNull,
          ...(dto.recipients !== undefined ? { recipients: dedupeEmails(dto.recipients) } : {}),
          ...(dto.frequency !== undefined ? { frequency: dto.frequency } : {}),
          ...(dto.format !== undefined ? { format: dto.format } : {}),
          ...(dto.nextRunAt !== undefined ? { nextRunAt: dto.nextRunAt } : {}),
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'scheduled_report.update', entityType: null, entityId: id, before, after }, db);
      return toScheduledReportDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.schedules.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'scheduled_report.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Running ----------------------------------------------------------------

  /** POST /reports/scheduled/:id/run: generate and email now, as the caller. `nextRunAt` is unchanged. */
  async runNow(user: RequestUser, id: string, now: Date = new Date()): Promise<ScheduledReportRunResponseDto> {
    const row = await this.schedules.findOneOrFail(user.organizationId, id);
    const { rendered, sent } = await this.execute(user, row, now);
    const after = await this.schedules.update(user.organizationId, id, { lastRunAt: now });
    await this.audit.record({ actor: user, action: 'scheduled_report.run', entityType: null, entityId: id });
    return { id, fileName: rendered.fileName, bytes: rendered.content.length, emailsQueued: sent, lastRunAt: now.toISOString(), nextRunAt: after.nextRunAt.toISOString() };
  }

  /**
   * Scheduler entry point: runs every schedule due at `now` (all organizations). Each one is claimed
   * first (nextRunAt advanced atomically), so a crash or a failing report never re-sends in a loop
   * and two API instances never both send. Returns how many schedules were emailed.
   */
  async processDue(now: Date = new Date()): Promise<number> {
    let ran = 0;
    for (const row of await this.schedules.findDue(now)) {
      const next = nextRunAfter(row.frequency, row.nextRunAt, now);
      if (!(await this.schedules.claim(row.organizationId, row.id, row.nextRunAt, next, now))) continue;
      try {
        const principal = row.createdById ? await this.principals.load(row.createdById, row.organizationId) : null;
        if (!principal || principal.isPortalUser) {
          this.logger.warn(`Scheduled report ${row.id} skipped: its creator is no longer an active staff user`);
          continue;
        }
        await this.execute(principal, row, now);
        ran++;
      } catch (e) {
        this.logger.error(`Scheduled report ${row.id} failed: ${(e as Error).message}`);
      }
    }
    return ran;
  }

  /** Generates, renders and emails one schedule as `principal`. Throws when no recipient could be sent to. */
  async execute(principal: RequestUser, row: ScheduledReportRow, now: Date): Promise<{ rendered: RenderedReport; sent: number }> {
    const reportType = row.reportType as SchedulableReportType;
    const filters = row.filters === null ? null : jsonObject(row.filters);
    await this.assertCanRun(principal, reportType, filters);
    const tables = await this.generate(principal, reportType, filters, row.name, now);
    const rendered = await renderReport(row.name, row.name, tables, row.format as ReportFormatValue, now);
    const sent = await this.send(row, rendered, tables, now);
    return { rendered, sent };
  }

  private async generate(principal: RequestUser, reportType: SchedulableReportType, filters: Record<string, unknown> | null, name: string, now: Date): Promise<ReportTable[]> {
    if (reportType === 'custom') {
      const saved = await this.customReports.findSaved(principal.organizationId, String(filters?.customReportId));
      if (!saved) throw new BadRequestException({ message: 'The saved custom report no longer exists', details: { field: 'filters.customReportId' } });
      const result = await this.customReports.execute(principal, this.customReports.definitionOf(saved));
      return this.customReports.toTables(saved.name, result);
    }
    const def = SCHEDULABLE_REPORTS[reportType];
    const data = await def.run(this.reports, principal, rangeFor(filters, now), now);
    return reportToTables(name || def.title, data);
  }

  private async send(row: ScheduledReportRow, rendered: RenderedReport, tables: ReportTable[], now: Date): Promise<number> {
    const date = now.toISOString().slice(0, 10);
    const subject = `${row.name} (${date})`;
    const intro = `<p>Your scheduled ${row.frequency} report <strong>${escape(row.name)}</strong> is attached (${rendered.fileName}).</p>`;
    const html = `${intro}${tablesToHtml(tables, 25)}<p style="color:#666;font-size:12px">Sent by Logisaar CRM. Manage scheduled reports under Reports.</p>`;
    let sent = 0;
    let lastError: Error | null = null;
    for (const to of row.recipients) {
      try {
        await this.email.send({
          from: this.from,
          to,
          subject,
          html,
          text: `Your scheduled report "${row.name}" is attached (${rendered.fileName}).`,
          attachments: [{ filename: rendered.fileName, content: rendered.content, contentType: rendered.contentType }],
        });
        sent++;
      } catch (e) {
        lastError = e as Error;
        this.logger.warn(`Scheduled report ${row.id}: email to ${to} failed: ${lastError.message}`);
      }
    }
    if (row.recipients.length && sent === 0) throw new Error(`No report email could be sent: ${lastError?.message ?? 'unknown error'}`);
    return sent;
  }

  /** The principal must be able to see the report: reports:read + the report's own permission (custom: the entity's). */
  private async assertCanRun(user: RequestUser, reportType: SchedulableReportType, filters: Record<string, unknown> | null): Promise<void> {
    const forbid = (p: string) => new ForbiddenException({ message: 'Insufficient permissions', details: { missing: [p] } });
    if (!hasPermission(user, 'reports:read')) throw forbid('reports:read');
    if (reportType === 'custom') {
      const saved = await this.customReports.findSaved(user.organizationId, String(filters?.customReportId));
      if (!saved) throw new BadRequestException({ message: 'filters.customReportId not found', details: { field: 'filters.customReportId' } });
      this.customReports.buildQuery(user, this.customReports.definitionOf(saved));
      return;
    }
    const permission = SCHEDULABLE_REPORTS[reportType].permission;
    if (permission && !hasPermission(user, permission)) throw forbid(permission);
  }
}

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
