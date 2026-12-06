import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { CreateSavedFilterDto, ListSavedFiltersQueryDto, SavedFilterResponseDto } from './dto/saved-filter.dto';
import { toSavedFilterDto } from './saved-filters.mapper';
import { SAVED_FILTER_SORTABLE, SavedFiltersRepository } from './saved-filters.repository';

@Injectable()
export class SavedFiltersService {
  constructor(
    private readonly filters: SavedFiltersRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  /** Only the caller's own saved filters, optionally narrowed to one resource (e.g. `?resource=clients`). */
  async list(user: RequestUser, query: ListSavedFiltersQueryDto) {
    const where: Prisma.SavedFilterWhereInput = { userId: user.id, ...(query.resource ? { resource: query.resource } : {}) };
    const { rows, total } = await this.filters.findPage(user.organizationId, {
      where,
      ...buildListArgs(query, { sortable: SAVED_FILTER_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toSavedFilterDto), total, query);
  }

  create(user: RequestUser, dto: CreateSavedFilterDto): Promise<SavedFilterResponseDto> {
    const name = dto.name.trim();
    const resource = dto.resource.trim();
    return this.tx.run(async (db) => {
      if (await this.filters.nameTaken(user.organizationId, user.id, resource, name, db)) {
        throw new ConflictException({ message: `You already have a saved filter named "${name}" for ${resource}`, details: { field: 'name' } });
      }
      const row = await this.filters.create(user.organizationId, { userId: user.id, resource, name, query: dto.query as Prisma.InputJsonValue }, db);
      await this.audit.record({ actor: user, action: 'saved_filter.create', entityType: null, entityId: row.id, after: row }, db);
      return toSavedFilterDto(row);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const existing = await this.filters.findOneOrFail(user.organizationId, id, db);
      if (existing.userId !== user.id) throw new ForbiddenException({ message: 'You can only delete your own saved filters' });
      const before = await this.filters.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'saved_filter.delete', entityType: null, entityId: id, before }, db);
    });
  }
}
