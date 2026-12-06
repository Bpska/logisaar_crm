import { Injectable } from '@nestjs/common';
import type { Company, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const COMPANY_SORTABLE = ['createdAt', 'updatedAt', 'name', 'industry', 'city'] as const satisfies readonly (keyof Prisma.CompanyOrderByWithRelationInput)[];
export const COMPANY_SEARCH_FIELDS = ['name', 'legalName', 'email', 'phone', 'industry'] as const satisfies readonly (keyof Prisma.CompanyWhereInput)[];

@Injectable()
export class CompaniesRepository extends BaseRepository<
  Company,
  Prisma.CompanyWhereInput,
  Prisma.CompanyUncheckedCreateInput,
  Prisma.CompanyUncheckedUpdateInput,
  Prisma.CompanyOrderByWithRelationInput
> {
  protected readonly entityName = 'Company';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.company;
  }

  /**
   * Returns the company with this name, creating it if needed. (organization_id, name)
   * is unique INCLUDING soft-deleted rows, so a soft-deleted match is restored.
   */
  async findOrCreateByName(
    orgId: string,
    data: Omit<Prisma.CompanyUncheckedCreateInput, 'organizationId'> & { name: string },
    db: Db,
  ): Promise<Company> {
    const existing = await db.company.findFirst({
      where: { organizationId: orgId, name: { equals: data.name, mode: 'insensitive' } },
    });
    if (!existing) return this.create(orgId, data, db);
    if (existing.deletedAt) return db.company.update({ where: { id: existing.id }, data: { deletedAt: null } });
    return existing;
  }
}
