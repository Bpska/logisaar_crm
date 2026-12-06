import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';

export type OrganizationRow = Prisma.OrganizationGetPayload<object>;

/**
 * The organizations table IS the tenant (no organization_id column), so it can't use
 * BaseRepository. Every method is keyed by the caller's own org id + deletedAt IS NULL.
 */
@Injectable()
export class OrganizationRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findOrFail(orgId: string, db: Db = this.prisma): Promise<OrganizationRow> {
    const row = await db.organization.findFirst({ where: { id: orgId, deletedAt: null } });
    if (!row) throw new NotFoundException({ message: 'Organization not found', details: { id: orgId } });
    return row;
  }

  async update(orgId: string, data: Prisma.OrganizationUncheckedUpdateInput, db: Db = this.prisma): Promise<OrganizationRow> {
    await this.findOrFail(orgId, db);
    return db.organization.update({ where: { id: orgId }, data });
  }
}
