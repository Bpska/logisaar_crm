import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import type { CreateSeoReportDto, ListSeoReportsQueryDto, SeoReportResponseDto, UpdateSeoReportDto } from './dto/seo-report.dto';
import { toSeoReportDto } from './seo-reports.mapper';
import { SEO_REPORT_SEARCH_FIELDS, SEO_REPORT_SORTABLE, SeoReportsRepository } from './seo-reports.repository';

export function buildSeoReportFilters(query: ListSeoReportsQueryDto): Prisma.SeoReportWhereInput {
  const and: Prisma.SeoReportWhereInput[] = [];
  const search = buildSearchWhere(query.q, SEO_REPORT_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.clientId) and.push({ clientId: query.clientId });
  return and.length ? { AND: and } : {};
}

/** Staff CRUD for per-client SEO/marketing reports. Portal visibility (published only, own client) lives in PortalService. */
@Injectable()
export class SeoReportsService {
  constructor(
    private readonly reports: SeoReportsRepository,
    private readonly clients: ClientsRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListSeoReportsQueryDto): Promise<PaginatedResponse<SeoReportResponseDto>> {
    const { rows, total } = await this.reports.findPage(user.organizationId, {
      where: buildSeoReportFilters(query),
      ...buildListArgs(query, { sortable: SEO_REPORT_SORTABLE, defaultSort: '-period' }),
    });
    return paginate(rows.map(toSeoReportDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<SeoReportResponseDto> {
    return toSeoReportDto(await this.reports.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateSeoReportDto): Promise<SeoReportResponseDto> {
    return this.tx.run(async (db) => {
      if (!(await this.clients.exists(user.organizationId, dto.clientId, db))) {
        throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
      }
      const { metrics, ...rest } = dto;
      const row = await this.reports.create(
        user.organizationId,
        { ...rest, metrics: (metrics ?? {}) as Prisma.InputJsonObject, createdById: user.id },
        db,
      );
      await this.audit.record({ actor: user, action: 'seo_report.create', entityType: null, entityId: row.id, after: row }, db);
      return toSeoReportDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateSeoReportDto): Promise<SeoReportResponseDto> {
    return this.tx.run(async (db) => {
      if (dto.clientId && !(await this.clients.exists(user.organizationId, dto.clientId, db))) {
        throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
      }
      const before = await this.reports.findOneOrFail(user.organizationId, id, db);
      const { metrics, ...rest } = dto;
      const after = await this.reports.update(
        user.organizationId,
        id,
        { ...rest, ...(metrics !== undefined ? { metrics: metrics as Prisma.InputJsonObject } : {}) },
        db,
      );
      await this.audit.record({ actor: user, action: 'seo_report.update', entityType: null, entityId: id, before, after }, db);
      return toSeoReportDto(after);
    });
  }

  /** Marks the report published (visible on the client portal) now. */
  publish(user: RequestUser, id: string): Promise<SeoReportResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.reports.findOneOrFail(user.organizationId, id, db);
      const after = await this.reports.update(user.organizationId, id, { publishedAt: new Date() }, db);
      await this.audit.record({ actor: user, action: 'seo_report.publish', entityType: null, entityId: id, before, after }, db);
      return toSeoReportDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.reports.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'seo_report.delete', entityType: null, entityId: id, before }, db);
    });
  }
}
