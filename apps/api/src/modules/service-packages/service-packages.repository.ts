import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const SERVICE_PACKAGE_INCLUDE = {
  service: { select: { id: true, name: true, type: true } },
  taxRate: { select: { id: true, name: true, rate: true } },
} as const satisfies Prisma.ServicePackageInclude;

export type ServicePackageRow = Prisma.ServicePackageGetPayload<{ include: typeof SERVICE_PACKAGE_INCLUDE }>;

export const SERVICE_PACKAGE_SORTABLE = ['createdAt', 'updatedAt', 'name', 'defaultPriceInr', 'isActive'] as const satisfies readonly (keyof Prisma.ServicePackageOrderByWithRelationInput)[];
export const SERVICE_PACKAGE_SEARCH_FIELDS = ['name', 'description', 'hsnSac'] as const satisfies readonly (keyof Prisma.ServicePackageWhereInput)[];

@Injectable()
export class ServicePackagesRepository extends BaseRepository<
  ServicePackageRow,
  Prisma.ServicePackageWhereInput,
  Prisma.ServicePackageUncheckedCreateInput,
  Prisma.ServicePackageUncheckedUpdateInput,
  Prisma.ServicePackageOrderByWithRelationInput
> {
  protected readonly entityName = 'Service package';
  protected override readonly include = SERVICE_PACKAGE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.servicePackage;
  }

  /** Live tax row of the org (for taxRateId validation). */
  async taxExists(orgId: string, taxId: string, db: Db = this.prisma): Promise<boolean> {
    return (await db.tax.count({ where: { organizationId: orgId, id: taxId, deletedAt: null } })) > 0;
  }
}
