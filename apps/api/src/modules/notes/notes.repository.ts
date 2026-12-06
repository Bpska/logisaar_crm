import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const NOTE_INCLUDE = { author: { select: USER_REF_SELECT } } as const satisfies Prisma.NoteInclude;
export type NoteRow = Prisma.NoteGetPayload<{ include: typeof NOTE_INCLUDE }>;
export const NOTE_SORTABLE = ['createdAt', 'updatedAt', 'isPinned'] as const satisfies readonly (keyof Prisma.NoteOrderByWithRelationInput)[];
export const NOTE_SEARCH_FIELDS = ['body'] as const satisfies readonly (keyof Prisma.NoteWhereInput)[];

@Injectable()
export class NotesRepository extends BaseRepository<
  NoteRow,
  Prisma.NoteWhereInput,
  Prisma.NoteUncheckedCreateInput,
  Prisma.NoteUncheckedUpdateInput,
  Prisma.NoteOrderByWithRelationInput
> {
  protected readonly entityName = 'Note';
  protected override readonly include = NOTE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.note;
  }
}
