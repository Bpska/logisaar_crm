import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type TaxRow = Prisma.TaxGetPayload<object>;

export const TAX_SORTABLE = ['createdAt', 'name', 'rate', 'type'] as const satisfies readonly (keyof Prisma.TaxOrderByWithRelationInput)[];
export const TAX_SEARCH_FIELDS = ['name', 'hsnSac'] as const satisfies readonly (keyof Prisma.TaxWhereInput)[];

@Injectable()
export class TaxesRepository extends BaseRepository<
  TaxRow,
  Prisma.TaxWhereInput,
  Prisma.TaxUncheckedCreateInput,
  Prisma.TaxUncheckedUpdateInput,
  Prisma.TaxOrderByWithRelationInput
> {
  protected readonly entityName = 'Tax';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.tax;
  }
}
