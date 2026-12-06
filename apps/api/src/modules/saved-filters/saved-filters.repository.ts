import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type SavedFilterRow = Prisma.SavedFilterGetPayload<object>;
export const SAVED_FILTER_SORTABLE = ['createdAt', 'updatedAt', 'name', 'resource'] as const satisfies readonly (keyof Prisma.SavedFilterOrderByWithRelationInput)[];

@Injectable()
export class SavedFiltersRepository extends BaseRepository<
  SavedFilterRow,
  Prisma.SavedFilterWhereInput,
  Prisma.SavedFilterUncheckedCreateInput,
  Prisma.SavedFilterUncheckedUpdateInput,
  Prisma.SavedFilterOrderByWithRelationInput
> {
  protected readonly entityName = 'Saved filter';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.savedFilter;
  }

  async nameTaken(orgId: string, userId: string, resource: string, name: string, db: Db = this.prisma): Promise<boolean> {
    return (await db.savedFilter.count({ where: { organizationId: orgId, userId, resource, name, deletedAt: null } })) > 0;
  }
}
