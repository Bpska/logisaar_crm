import { Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { RequestUser } from '../../common/types/request-user';
import { toAuditLogDto } from './audit.mapper';
import { AUDIT_LOG_SEARCH_FIELDS, AUDIT_LOG_SORTABLE, AuditLogsRepository } from './audit.repository';
import type { AuditLogResponseDto, ListAuditLogsQueryDto } from './dto/audit.dto';

/** Pure: query DTO -> Prisma where (tenant scope is added by the repository). */
export function buildAuditFilters(query: ListAuditLogsQueryDto): Prisma.AuditLogWhereInput {
  const and: Prisma.AuditLogWhereInput[] = [];
  const search = buildSearchWhere(query.q, AUDIT_LOG_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.actorId) and.push({ actorId: query.actorId });
  if (query.entityType) and.push({ entityType: query.entityType });
  if (query.entityId) and.push({ entityId: query.entityId });
  if (query.action) and.push({ action: { in: query.action } });
  const createdAt = range(query.from, query.to);
  if (createdAt) and.push({ createdAt });
  return and.length ? { AND: and } : {};
}

/** Read side of the audit trail. (Writing is `AuditService` in common/audit.) */
@Injectable()
export class AuditLogsService {
  constructor(private readonly logs: AuditLogsRepository) {}

  async list(user: RequestUser, query: ListAuditLogsQueryDto): Promise<PaginatedResponse<AuditLogResponseDto>> {
    const { rows, total } = await this.logs.findPage(user.organizationId, {
      where: buildAuditFilters(query),
      ...buildListArgs(query, { sortable: AUDIT_LOG_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toAuditLogDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<AuditLogResponseDto> {
    return toAuditLogDto(await this.logs.findOneOrFail(user.organizationId, id));
  }
}
