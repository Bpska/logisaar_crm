import { ForbiddenException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { EntityRefsService } from '../entity-refs/entity-refs.service';
import type { CreateNoteDto, ListNotesQueryDto, NoteResponseDto, UpdateNoteDto } from './dto/note.dto';
import { toNoteDto } from './notes.mapper';
import { NOTE_SEARCH_FIELDS, NOTE_SORTABLE, NotesRepository } from './notes.repository';

export function buildNoteFilters(query: ListNotesQueryDto): Prisma.NoteWhereInput {
  const and: Prisma.NoteWhereInput[] = [];
  const search = buildSearchWhere(query.q, NOTE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.entityType) and.push({ entityType: query.entityType });
  if (query.entityId) and.push({ entityId: query.entityId });
  if (query.authorId) and.push({ authorId: query.authorId });
  if (query.isPinned !== undefined) and.push({ isPinned: query.isPinned });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class NotesService {
  constructor(
    private readonly notes: NotesRepository,
    private readonly refs: EntityRefsService,
    private readonly audit: AuditService,
    private readonly activity: ActivityLogService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListNotesQueryDto): Promise<PaginatedResponse<NoteResponseDto>> {
    const { rows, total } = await this.notes.findPage(user.organizationId, {
      where: buildNoteFilters(query),
      ...buildListArgs(query, { sortable: NOTE_SORTABLE, defaultSort: '-isPinned,-createdAt' }),
    });
    return paginate(rows.map(toNoteDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<NoteResponseDto> {
    return toNoteDto(await this.notes.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateNoteDto): Promise<NoteResponseDto> {
    return this.tx.run(async (db) => {
      await this.refs.assertExists(user.organizationId, dto.entityType, dto.entityId, db);
      const { bodyJson, ...rest } = dto;
      const row = await this.notes.create(
        user.organizationId,
        { ...rest, ...(bodyJson ? { bodyJson: bodyJson as Prisma.InputJsonObject } : {}), authorId: user.id },
        db,
      );
      await this.audit.record({ actor: user, action: 'note.create', entityType: null, entityId: row.id, after: row }, db);
      await this.activity.log(
        { actor: user, organizationId: user.organizationId, entityType: dto.entityType, entityId: dto.entityId, action: 'note.created', description: 'Added a note', metadata: { noteId: row.id } },
        db,
      );
      return toNoteDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateNoteDto): Promise<NoteResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.notes.findOneOrFail(user.organizationId, id, db);
      this.assertCanModify(user, before.authorId);
      const { bodyJson, ...rest } = dto;
      const after = await this.notes.update(user.organizationId, id, { ...rest, ...(bodyJson ? { bodyJson: bodyJson as Prisma.InputJsonObject } : {}) }, db);
      await this.audit.record({ actor: user, action: 'note.update', entityType: null, entityId: id, before, after }, db);
      return toNoteDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const existing = await this.notes.findOneOrFail(user.organizationId, id, db);
      this.assertCanModify(user, existing.authorId);
      const before = await this.notes.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'note.delete', entityType: null, entityId: id, before }, db);
    });
  }

  /** Authors may change their own notes; everyone else needs `notes:delete` (moderators). */
  private assertCanModify(user: RequestUser, authorId: string | null): void {
    if (authorId === user.id || user.permissions.includes('notes:delete')) return;
    throw new ForbiddenException({ message: 'Only the author can change this note' });
  }
}
