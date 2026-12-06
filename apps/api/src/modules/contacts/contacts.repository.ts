import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const CONTACT_INCLUDE = {
  company: { select: { id: true, name: true } },
  client: { select: { id: true, name: true } },
} as const satisfies Prisma.ContactInclude;

export type ContactRow = Prisma.ContactGetPayload<{ include: typeof CONTACT_INCLUDE }>;

export const CONTACT_SORTABLE = ['createdAt', 'updatedAt', 'firstName', 'lastName', 'email', 'isPrimary'] as const satisfies readonly (keyof Prisma.ContactOrderByWithRelationInput)[];
export const CONTACT_SEARCH_FIELDS = ['firstName', 'lastName', 'email', 'phone', 'whatsappNumber'] as const satisfies readonly (keyof Prisma.ContactWhereInput)[];

@Injectable()
export class ContactsRepository extends BaseRepository<
  ContactRow,
  Prisma.ContactWhereInput,
  Prisma.ContactUncheckedCreateInput,
  Prisma.ContactUncheckedUpdateInput,
  Prisma.ContactOrderByWithRelationInput
> {
  protected readonly entityName = 'Contact';
  protected override readonly include = CONTACT_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.contact;
  }

  /** A client has at most one primary contact: demote the others. */
  async clearPrimary(orgId: string, clientId: string, exceptId: string | undefined, db: Db): Promise<void> {
    await db.contact.updateMany({
      where: { organizationId: orgId, deletedAt: null, clientId, isPrimary: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isPrimary: false },
    });
  }
}
