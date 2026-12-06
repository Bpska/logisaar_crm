import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const CREDIT_NOTE_INCLUDE = {
  invoice: { select: { id: true, invoiceNumber: true, clientId: true } },
} as const satisfies Prisma.CreditNoteInclude;

export type CreditNoteRow = Prisma.CreditNoteGetPayload<{ include: typeof CREDIT_NOTE_INCLUDE }>;
export const CREDIT_NOTE_SORTABLE = ['createdAt', 'amount', 'number'] as const satisfies readonly (keyof Prisma.CreditNoteOrderByWithRelationInput)[];
export const CREDIT_NOTE_SEARCH_FIELDS = ['number', 'reason'] as const satisfies readonly (keyof Prisma.CreditNoteWhereInput)[];

@Injectable()
export class CreditNotesRepository extends BaseRepository<
  CreditNoteRow,
  Prisma.CreditNoteWhereInput,
  Prisma.CreditNoteUncheckedCreateInput,
  Prisma.CreditNoteUncheckedUpdateInput,
  Prisma.CreditNoteOrderByWithRelationInput
> {
  protected readonly entityName = 'Credit note';
  protected override readonly include = CREDIT_NOTE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.creditNote;
  }

  /** Next 1-based sequence for this org's credit notes, serialized with an advisory lock (call inside a transaction). */
  async nextSequence(orgId: string, db: Db): Promise<number> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`credit-note-number:${orgId}`}))`;
    const count = await db.creditNote.count({ where: { organizationId: orgId } });
    return count + 1;
  }
}
