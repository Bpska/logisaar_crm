import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { hasPermission } from '../../common/guards/permissions.guard';
import { jsonObject } from '../../common/mapping/serialize';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import { leadScope, projectScope, taskScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { buildCustomReportQuery, CUSTOM_REPORT_ENTITIES, describeEntities } from './custom-report-builder';
import type { CustomReportQuery } from './custom-report-builder';
import { toCustomReportDto } from './custom-reports.mapper';
import { CUSTOM_REPORT_SORTABLE, CustomReportQueryRunner, CustomReportsRepository } from './custom-reports.repository';
import type { CustomReportRow } from './custom-reports.repository';
import { MAX_CUSTOM_REPORT_ROWS } from './dto/custom-report.dto';
import type {
  CustomReportEntityDto,
  CustomReportResponseDto,
  CustomReportResultDto,
  ListCustomReportsQueryDto,
  RunCustomReportDto,
  SaveCustomReportDto,
  UpdateCustomReportDto,
} from './dto/custom-report.dto';
import { flattenRow, renderReport, toCell } from './report-export';
import type { RenderedReport, ReportFormatValue, ReportTable } from './report-export';

/** A custom report definition as stored / submitted (before validation). */
export interface CustomReportDefinition {
  entity: string;
  fields: string[];
  filters?: Record<string, unknown> | null;
  groupBy?: string | null;
}

const SEARCH_FIELDS = ['name'] as const satisfies readonly (keyof Prisma.CustomReportWhereInput)[];

/** Pure: Decimal → 2dp string, Date → ISO; numbers / booleans / strings / null pass through. */
export function normalizeCell(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
  return toCell(v);
}

/** Pure: Prisma `groupBy` output → flat rows `{ [groupBy], count, <field>_sum… }`, largest groups first. */
export function shapeGroupedRows(q: CustomReportQuery, groups: Record<string, unknown>[]): { columns: string[]; rows: Record<string, unknown>[] } {
  const groupBy = q.groupBy as string;
  const columns = [groupBy, 'count', ...q.sumFields.map((f) => `${f}_sum`)];
  const rows = groups.map((g) => {
    const count = (g._count as { _all?: number } | undefined)?._all ?? 0;
    const sums = (g._sum ?? {}) as Record<string, unknown>;
    const row: Record<string, unknown> = { [groupBy]: normalizeCell(g[groupBy]), count };
    for (const f of q.sumFields) row[`${f}_sum`] = normalizeCell(sums[f]);
    return row;
  });
  rows.sort((a, b) => (b.count as number) - (a.count as number) || String(a[groupBy] ?? '').localeCompare(String(b[groupBy] ?? '')));
  return { columns, rows };
}

/** Pure: plain rows in the requested column order. */
export function shapePlainRows(q: CustomReportQuery, raw: Record<string, unknown>[]): Record<string, unknown>[] {
  return raw.map((r) => Object.fromEntries(q.fields.map((f) => [f, normalizeCell(r[f])])));
}

/** Pure: the caller's record-level scope for the entity ("own records only" roles), if any. */
export function recordScopeFor(user: RequestUser, entity: CustomReportQuery['entity']): object | undefined {
  switch (entity) {
    case 'leads':
      return leadScope(user);
    case 'projects':
      return projectScope(user);
    case 'tasks':
      return taskScope(user);
    default:
      return undefined;
  }
}

/**
 * Custom report builder: validates a definition against the hard-coded allow-list
 * (custom-report-builder.ts), runs it with the caller's tenant + record scope, and stores named
 * definitions. The caller must hold the entity's own read permission (e.g. `invoices:read`) in
 * addition to `reports:read`, so the builder never exposes data the user could not list directly.
 */
@Injectable()
export class CustomReportsService {
  constructor(
    private readonly reports: CustomReportsRepository,
    private readonly runner: CustomReportQueryRunner,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  /** GET /reports/custom/entities: the allow-list, limited to entities the caller may read. */
  entities(user: RequestUser): CustomReportEntityDto[] {
    return describeEntities().filter((e) => user.permissions.includes(e.permission as RequestUser['permissions'][number]));
  }

  /** Validates the definition and the caller's access to its entity. */
  buildQuery(user: RequestUser, def: CustomReportDefinition): CustomReportQuery {
    const q = buildCustomReportQuery({ entity: def.entity, fields: def.fields, filters: def.filters ?? null, groupBy: def.groupBy ?? null });
    const permission = CUSTOM_REPORT_ENTITIES[q.entity].permission;
    if (!hasPermission(user, permission)) throw new ForbiddenException({ message: 'Insufficient permissions', details: { missing: [permission] } });
    return q;
  }

  /** Runs a definition as `user` (tenant scope + the user's record scope). */
  async execute(user: RequestUser, def: CustomReportDefinition): Promise<CustomReportResultDto> {
    const q = this.buildQuery(user, def);
    const scope = recordScopeFor(user, q.entity);
    if (q.groupBy) {
      const { columns, rows } = shapeGroupedRows(q, await this.runner.groupRows(user.organizationId, q, scope));
      const truncated = rows.length > MAX_CUSTOM_REPORT_ROWS;
      const kept = rows.slice(0, MAX_CUSTOM_REPORT_ROWS);
      return { entity: q.entity, fields: q.fields, groupBy: q.groupBy, columns, rows: kept, rowCount: kept.length, truncated };
    }
    const raw = await this.runner.findRows(user.organizationId, q, MAX_CUSTOM_REPORT_ROWS, scope);
    const truncated = raw.length > MAX_CUSTOM_REPORT_ROWS;
    const rows = shapePlainRows(q, raw.slice(0, MAX_CUSTOM_REPORT_ROWS));
    return { entity: q.entity, fields: q.fields, groupBy: null, columns: q.fields, rows, rowCount: rows.length, truncated };
  }

  /** POST /reports/custom/run: ad-hoc run; with `name` the definition is also saved (needs reports:write). */
  async run(user: RequestUser, dto: RunCustomReportDto): Promise<CustomReportResultDto> {
    if (dto.name !== undefined && !hasPermission(user, 'reports:write')) {
      throw new ForbiddenException({ message: 'Insufficient permissions', details: { missing: ['reports:write'] } });
    }
    const result = await this.execute(user, dto);
    if (dto.name !== undefined) result.saved = await this.create(user, { name: dto.name, entity: dto.entity, fields: dto.fields, filters: dto.filters, groupBy: dto.groupBy });
    return result;
  }

  /** POST /reports/custom/:id/run */
  async runSaved(user: RequestUser, id: string): Promise<CustomReportResultDto> {
    return this.execute(user, this.definitionOf(await this.reports.findOneOrFail(user.organizationId, id)));
  }

  /** Renders a result as CSV / PDF. */
  async render(title: string, result: CustomReportResultDto, format: ReportFormatValue, now: Date = new Date()): Promise<RenderedReport> {
    return renderReport(title, title, this.toTables(title, result), format, now);
  }

  toTables(title: string, result: CustomReportResultDto): ReportTable[] {
    const rows = result.rows.map((r) => flattenRow(Object.fromEntries(result.columns.map((c) => [c, r[c]]))));
    const note = result.truncated ? ` (first ${result.rowCount} rows)` : '';
    return [{ title: `${title}${note}`, rows }];
  }

  async exportAdHoc(user: RequestUser, dto: RunCustomReportDto, format: ReportFormatValue): Promise<RenderedReport> {
    const result = await this.execute(user, dto);
    return this.render(`Custom report: ${result.entity}`, result, format);
  }

  async exportSaved(user: RequestUser, id: string, format: ReportFormatValue): Promise<RenderedReport> {
    const row = await this.reports.findOneOrFail(user.organizationId, id);
    return this.render(row.name, await this.execute(user, this.definitionOf(row)), format);
  }

  // ----- Saved definitions ---------------------------------------------------

  async list(user: RequestUser, query: ListCustomReportsQueryDto): Promise<PaginatedResponse<CustomReportResponseDto>> {
    const search = buildSearchWhere(query.q, SEARCH_FIELDS);
    const { rows, total } = await this.reports.findPage(user.organizationId, {
      where: search ?? {},
      ...buildListArgs(query, { sortable: CUSTOM_REPORT_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toCustomReportDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<CustomReportResponseDto> {
    return toCustomReportDto(await this.reports.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: SaveCustomReportDto): Promise<CustomReportResponseDto> {
    const q = this.buildQuery(user, dto);
    return this.tx.run(async (db) => {
      const row = await this.reports.create(
        user.organizationId,
        { name: dto.name, entity: q.entity, fields: q.fields, filters: (dto.filters ?? undefined) as Prisma.InputJsonValue | undefined, groupBy: q.groupBy, createdById: user.id },
        db,
      );
      await this.audit.record({ actor: user, action: 'custom_report.create', entityType: null, entityId: row.id, after: row }, db);
      return toCustomReportDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateCustomReportDto): Promise<CustomReportResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.reports.findOneOrFail(user.organizationId, id, db);
      const current = this.definitionOf(before);
      const merged: CustomReportDefinition = {
        entity: dto.entity ?? current.entity,
        fields: dto.fields ?? current.fields,
        filters: dto.filters !== undefined ? dto.filters : current.filters,
        groupBy: dto.groupBy !== undefined ? dto.groupBy : current.groupBy,
      };
      const q = this.buildQuery(user, merged);
      const after = await this.reports.update(
        user.organizationId,
        id,
        {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          entity: q.entity,
          fields: q.fields,
          filters: merged.filters ? (merged.filters as Prisma.InputJsonValue) : Prisma.DbNull,
          groupBy: q.groupBy,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'custom_report.update', entityType: null, entityId: id, before, after }, db);
      return toCustomReportDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.reports.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'custom_report.delete', entityType: null, entityId: id, before }, db);
    });
  }

  /** Loads a saved definition (org-scoped; 404 otherwise). Used by scheduled reports. */
  findSaved(orgId: string, id: string): Promise<CustomReportRow | null> {
    return this.reports.findOne(orgId, id);
  }

  definitionOf(row: CustomReportRow): CustomReportDefinition {
    if (row.filters !== null && (typeof row.filters !== 'object' || Array.isArray(row.filters))) {
      throw new BadRequestException({ message: 'Stored custom report filters are invalid', details: { id: row.id } });
    }
    return { entity: row.entity, fields: row.fields, filters: row.filters === null ? null : jsonObject(row.filters), groupBy: row.groupBy };
  }
}
