import { Injectable } from '@nestjs/common';
import type { CampaignRecipientStatus, Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';
import type { DesiredRecipient } from './lib/audience';

export const CAMPAIGN_INCLUDE = { createdBy: { select: USER_REF_SELECT } } as const satisfies Prisma.CampaignInclude;
export type CampaignRow = Prisma.CampaignGetPayload<{ include: typeof CAMPAIGN_INCLUDE }>;
export const CAMPAIGN_SORTABLE = ['createdAt', 'updatedAt', 'name', 'status', 'scheduledAt', 'startedAt', 'totalRecipients'] as const satisfies readonly (keyof Prisma.CampaignOrderByWithRelationInput)[];
export const CAMPAIGN_SEARCH_FIELDS = ['name', 'description'] as const satisfies readonly (keyof Prisma.CampaignWhereInput)[];

@Injectable()
export class CampaignsRepository extends BaseRepository<
  CampaignRow,
  Prisma.CampaignWhereInput,
  Prisma.CampaignUncheckedCreateInput,
  Prisma.CampaignUncheckedUpdateInput,
  Prisma.CampaignOrderByWithRelationInput
> {
  protected readonly entityName = 'Campaign';
  protected override readonly include = CAMPAIGN_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.campaign;
  }

  /** Atomic status transition: only succeeds while the campaign is still in one of `from`. */
  async transition(orgId: string, id: string, from: Prisma.CampaignWhereInput['status'], data: Prisma.CampaignUncheckedUpdateManyInput, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.campaign.updateMany({ where: { id, organizationId: orgId, deletedAt: null, status: from }, data });
    return count === 1;
  }

  /** Cross-tenant scan for the scheduler: scheduled campaigns whose time has come. */
  findDue(now: Date, limit = 20, db: Db = this.prisma) {
    return db.campaign.findMany({
      where: { status: 'scheduled', scheduledAt: { lte: now }, deletedAt: null },
      select: { id: true, organizationId: true },
      orderBy: { scheduledAt: 'asc' },
      take: limit,
    });
  }
}

export type CampaignRecipientRow = Prisma.CampaignRecipientGetPayload<object>;
export const RECIPIENT_SORTABLE = ['createdAt', 'name', 'address', 'status', 'sentAt'] as const satisfies readonly (keyof Prisma.CampaignRecipientOrderByWithRelationInput)[];
export const RECIPIENT_SEARCH_FIELDS = ['name', 'address'] as const satisfies readonly (keyof Prisma.CampaignRecipientWhereInput)[];

@Injectable()
export class CampaignRecipientsRepository extends BaseRepository<
  CampaignRecipientRow,
  Prisma.CampaignRecipientWhereInput,
  Prisma.CampaignRecipientUncheckedCreateInput,
  Prisma.CampaignRecipientUncheckedUpdateInput,
  Prisma.CampaignRecipientOrderByWithRelationInput
> {
  protected readonly entityName = 'Campaign recipient';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.campaignRecipient;
  }

  findByMessageId(orgId: string, messageId: string, db?: Db) {
    return this.findFirst(orgId, { messageId }, db);
  }

  async statusCounts(orgId: string, campaignId: string, db: Db = this.prisma): Promise<Partial<Record<CampaignRecipientStatus, number>>> {
    const rows = await db.campaignRecipient.groupBy({
      by: ['status'],
      where: { organizationId: orgId, campaignId, deletedAt: null },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  }

  /**
   * Makes the pending recipients match `desired`: adds missing addresses, revives soft-deleted ones and
   * soft-deletes pending recipients that left the audience. Recipients already contacted are never touched.
   * (unique(campaign, address) spans soft-deleted rows, hence the revive path.)
   */
  async syncPending(orgId: string, campaignId: string, desired: DesiredRecipient[], db: Db = this.prisma): Promise<{ added: number; removed: number }> {
    const existing = await db.campaignRecipient.findMany({ where: { organizationId: orgId, campaignId } });
    const byAddress = new Map(existing.map((r) => [r.address, r]));
    const wanted = new Set(desired.map((d) => d.address));
    let added = 0;
    let removed = 0;

    const toCreate: Prisma.CampaignRecipientCreateManyInput[] = [];
    for (const d of desired) {
      const row = byAddress.get(d.address);
      const data = { leadId: d.leadId, contactId: d.contactId, clientId: d.clientId, name: d.name, variables: d.variables };
      if (!row) {
        toCreate.push({ organizationId: orgId, campaignId, address: d.address, ...data });
        added++;
      } else if (row.deletedAt) {
        await db.campaignRecipient.update({ where: { id: row.id }, data: { ...data, deletedAt: null, status: 'pending', messageId: null, error: null } });
        added++;
      } else if (row.status === 'pending' && !row.messageId) {
        await db.campaignRecipient.update({ where: { id: row.id }, data });
      }
    }
    if (toCreate.length) await db.campaignRecipient.createMany({ data: toCreate, skipDuplicates: true });

    for (const row of existing) {
      if (!row.deletedAt && row.status === 'pending' && !row.messageId && !wanted.has(row.address)) {
        await db.campaignRecipient.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
        removed++;
      }
    }
    return { added, removed };
  }
}
