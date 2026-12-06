import { Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { CANNED_RESPONSE_SEARCH_FIELDS, CANNED_RESPONSE_SORTABLE, CannedResponsesRepository } from './comms.repository';
import { toCannedResponseDto } from './comms.mapper';
import type { CannedResponseResponseDto, CreateCannedResponseDto, ListCannedResponsesQueryDto, UpdateCannedResponseDto } from './dto/canned-response.dto';

export function buildCannedResponseFilters(query: ListCannedResponsesQueryDto): Prisma.CannedResponseWhereInput {
  const search = buildSearchWhere(query.q, CANNED_RESPONSE_SEARCH_FIELDS);
  const and: Prisma.CannedResponseWhereInput[] = [];
  if (search) and.push(search);
  if (query.channel) and.push({ OR: [{ channel: query.channel }, { channel: null }] });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class CannedResponsesService {
  constructor(
    private readonly cannedResponses: CannedResponsesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListCannedResponsesQueryDto): Promise<PaginatedResponse<CannedResponseResponseDto>> {
    const { rows, total } = await this.cannedResponses.findPage(user.organizationId, {
      where: buildCannedResponseFilters(query),
      ...buildListArgs(query, { sortable: CANNED_RESPONSE_SORTABLE, defaultSort: 'shortcut' }),
    });
    return paginate(rows.map(toCannedResponseDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<CannedResponseResponseDto> {
    return toCannedResponseDto(await this.cannedResponses.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateCannedResponseDto): Promise<CannedResponseResponseDto> {
    return this.tx.run(async (db) => {
      const row = await this.cannedResponses.create(
        user.organizationId,
        { title: dto.title, shortcut: dto.shortcut.toLowerCase(), body: dto.body, channel: dto.channel ?? null, isActive: dto.isActive ?? true, createdById: user.id },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'canned_response', entityId: row.id, after: row }, db);
      return toCannedResponseDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateCannedResponseDto): Promise<CannedResponseResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.cannedResponses.findOneOrFail(user.organizationId, id, db);
      const after = await this.cannedResponses.update(user.organizationId, id, { ...dto, ...(dto.shortcut ? { shortcut: dto.shortcut.toLowerCase() } : {}) }, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'canned_response', entityId: id, before, after }, db);
      return toCannedResponseDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.cannedResponses.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'canned_response', entityId: id, before }, db);
    });
  }
}
