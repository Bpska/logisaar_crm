import { ConflictException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { EntityRefsService } from '../entity-refs/entity-refs.service';
import type { CreateTagDto, ListTagsQueryDto, TagAttachmentResponseDto, TagResponseDto, TagsByEntityQueryDto, TagTargetDto, UpdateTagDto } from './dto/tag.dto';
import { toTagDto } from './tags.mapper';
import { TAG_SEARCH_FIELDS, TAG_SORTABLE, TaggablesRepository, TagsRepository } from './tags.repository';

@Injectable()
export class TagsService {
  constructor(
    private readonly tags: TagsRepository,
    private readonly taggables: TaggablesRepository,
    private readonly refs: EntityRefsService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListTagsQueryDto): Promise<PaginatedResponse<TagResponseDto>> {
    const { rows, total } = await this.tags.findPage(user.organizationId, {
      where: buildSearchWhere(query.q, TAG_SEARCH_FIELDS) ?? {},
      ...buildListArgs(query, { sortable: TAG_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toTagDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<TagResponseDto> {
    return toTagDto(await this.tags.findOneOrFail(user.organizationId, id));
  }

  async listForEntity(user: RequestUser, query: TagsByEntityQueryDto): Promise<TagResponseDto[]> {
    await this.refs.assertExists(user.organizationId, query.entityType, query.entityId);
    return (await this.tags.findByEntity(user.organizationId, query.entityType, query.entityId)).map(toTagDto);
  }

  create(user: RequestUser, dto: CreateTagDto): Promise<TagResponseDto> {
    const name = dto.name.trim();
    return this.tx.run(async (db) => {
      if (await this.tags.nameTaken(user.organizationId, name, undefined, db)) {
        throw new ConflictException({ message: `A tag named "${name}" already exists`, details: { field: 'name' } });
      }
      const deleted = await this.tags.findDeletedByName(user.organizationId, name, db);
      const row = deleted
        ? await this.tags.restore(user.organizationId, deleted.id, { color: dto.color ?? null }, db)
        : await this.tags.create(user.organizationId, { name, color: dto.color ?? null }, db);
      await this.audit.record({ actor: user, action: 'tag.create', entityType: null, entityId: row.id, after: row }, db);
      return toTagDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateTagDto): Promise<TagResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.tags.findOneOrFail(user.organizationId, id, db);
      const name = dto.name?.trim();
      if (name && (await this.tags.nameTaken(user.organizationId, name, id, db))) {
        throw new ConflictException({ message: `A tag named "${name}" already exists`, details: { field: 'name' } });
      }
      const after = await this.tags.update(user.organizationId, id, { ...(name ? { name } : {}), ...(dto.color !== undefined ? { color: dto.color } : {}) }, db);
      await this.audit.record({ actor: user, action: 'tag.update', entityType: null, entityId: id, before, after }, db);
      return toTagDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      await this.tags.findOneOrFail(user.organizationId, id, db);
      await this.taggables.detachAll(user.organizationId, id, db);
      const before = await this.tags.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'tag.delete', entityType: null, entityId: id, before }, db);
    });
  }

  attach(user: RequestUser, id: string, dto: TagTargetDto): Promise<TagAttachmentResponseDto> {
    return this.tx.run(async (db) => {
      await this.tags.findOneOrFail(user.organizationId, id, db);
      await this.refs.assertExists(user.organizationId, dto.entityType, dto.entityId, db);
      const changed = await this.taggables.attach(user.organizationId, id, dto.entityType, dto.entityId, db);
      if (changed) {
        await this.audit.record({ actor: user, action: 'tag.attach', entityType: dto.entityType, entityId: dto.entityId, after: { tagId: id } }, db);
      }
      return { tagId: id, entityType: dto.entityType, entityId: dto.entityId, changed };
    });
  }

  detach(user: RequestUser, id: string, dto: TagTargetDto): Promise<TagAttachmentResponseDto> {
    return this.tx.run(async (db) => {
      await this.tags.findOneOrFail(user.organizationId, id, db);
      const changed = await this.taggables.detach(user.organizationId, id, dto.entityType, dto.entityId, db);
      if (changed) {
        await this.audit.record({ actor: user, action: 'tag.detach', entityType: dto.entityType, entityId: dto.entityId, before: { tagId: id } }, db);
      }
      return { tagId: id, entityType: dto.entityType, entityId: dto.entityId, changed };
    });
  }
}
