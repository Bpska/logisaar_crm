import { Injectable } from '@nestjs/common';
import type { Integration, IntegrationProvider, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type IntegrationRow = Integration;
export const INTEGRATION_SORTABLE = ['createdAt', 'updatedAt', 'provider', 'name', 'status'] as const satisfies readonly (keyof Prisma.IntegrationOrderByWithRelationInput)[];
export const INTEGRATION_SEARCH_FIELDS = ['name'] as const satisfies readonly (keyof Prisma.IntegrationWhereInput)[];

@Injectable()
export class IntegrationsRepository extends BaseRepository<
  IntegrationRow,
  Prisma.IntegrationWhereInput,
  Prisma.IntegrationUncheckedCreateInput,
  Prisma.IntegrationUncheckedUpdateInput,
  Prisma.IntegrationOrderByWithRelationInput
> {
  protected readonly entityName = 'Integration';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.integration;
  }

  /** Newest connected integration of a provider for the tenant. */
  findConnected(orgId: string, provider: IntegrationProvider, db?: Db): Promise<IntegrationRow | null> {
    return this.findFirst(orgId, { provider, status: 'connected' }, db);
  }

  /**
   * Cross-tenant lookup used only to route inbound webhooks (the org is unknown until the
   * provider account id, e.g. the WhatsApp phone_number_id, is resolved).
   */
  findByExternalAccount(provider: IntegrationProvider, externalAccountId: string, db: Db = this.prisma): Promise<IntegrationRow | null> {
    return db.integration.findFirst({ where: { provider, externalAccountId, deletedAt: null, status: 'connected' } });
  }
}
