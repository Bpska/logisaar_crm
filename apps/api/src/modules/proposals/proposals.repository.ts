import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const PROPOSAL_INCLUDE = {
  items: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
  createdBy: { select: USER_REF_SELECT },
  client: { select: { id: true, name: true, email: true, gstin: true, stateCode: true, placeOfSupply: true, billingAddress: true } },
  lead: { select: { id: true, name: true, email: true, phone: true, companyName: true, convertedClientId: true } },
  deal: { select: { id: true, title: true, clientId: true, ownerId: true, pipelineId: true, serviceType: true, status: true } },
} as const satisfies Prisma.ProposalInclude;

export type ProposalRow = Prisma.ProposalGetPayload<{ include: typeof PROPOSAL_INCLUDE }>;

export const PROPOSAL_SORTABLE = ['createdAt', 'updatedAt', 'number', 'title', 'status', 'total', 'validUntil', 'sentAt'] as const satisfies readonly (keyof Prisma.ProposalOrderByWithRelationInput)[];
export const PROPOSAL_SEARCH_FIELDS = ['number', 'title'] as const satisfies readonly (keyof Prisma.ProposalWhereInput)[];

@Injectable()
export class ProposalsRepository extends BaseRepository<
  ProposalRow,
  Prisma.ProposalWhereInput,
  Prisma.ProposalUncheckedCreateInput,
  Prisma.ProposalUncheckedUpdateInput,
  Prisma.ProposalOrderByWithRelationInput
> {
  protected readonly entityName = 'Proposal';
  protected override readonly include = PROPOSAL_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.proposal;
  }

  /** Looked up by the raw share token, across orgs (the token itself is the credential). */
  findByShareToken(token: string, db: Db = this.prisma): Promise<ProposalRow | null> {
    return db.proposal.findFirst({ where: { publicToken: token, deletedAt: null }, include: PROPOSAL_INCLUDE });
  }

  /** Row lock for the rest of the transaction: acceptance / rejection must not interleave. */
  async lock(orgId: string, id: string, db: Db): Promise<void> {
    await db.$queryRaw`SELECT id FROM proposals WHERE id = ${id}::uuid AND organization_id = ${orgId}::uuid FOR UPDATE`;
  }

  /** One public view: a proposal_views row + the denormalised counter. */
  async recordView(orgId: string, proposalId: string, view: { ip: string | null; userAgent: string | null }, db: Db): Promise<void> {
    await db.proposalView.create({ data: { organizationId: orgId, proposalId, ip: view.ip, userAgent: view.userAgent } });
    await db.proposal.updateMany({ where: { id: proposalId, organizationId: orgId }, data: { shareViewCount: { increment: 1 } } });
  }

  listViews(orgId: string, proposalId: string, take = 100, db: Db = this.prisma) {
    return db.proposalView.findMany({ where: { organizationId: orgId, proposalId, deletedAt: null }, orderBy: { viewedAt: 'desc' }, take });
  }

  /**
   * Next `PRO-<year>-<NNNN>`. The (organization, number) unique index also covers
   * soft-deleted rows, so they are counted here (no deletedAt filter).
   */
  async nextNumber(orgId: string, year: number, db: Db): Promise<string> {
    const prefix = `PRO-${year}-`;
    const last = await db.proposal.findFirst({
      where: { organizationId: orgId, number: { startsWith: prefix } },
      orderBy: { number: 'desc' },
      select: { number: true },
    });
    const seq = last ? Number.parseInt(last.number.slice(prefix.length), 10) || 0 : 0;
    return `${prefix}${String(seq + 1).padStart(4, '0')}`;
  }
}

export type ProposalItemRow = ProposalRow['items'][number];


export const PROPOSAL_ITEM_SORTABLE = ['position', 'createdAt'] as const satisfies readonly (keyof Prisma.ProposalItemOrderByWithRelationInput)[];

@Injectable()
export class ProposalItemsRepository extends BaseRepository<
  ProposalItemRow,
  Prisma.ProposalItemWhereInput,
  Prisma.ProposalItemUncheckedCreateInput,
  Prisma.ProposalItemUncheckedUpdateInput,
  Prisma.ProposalItemOrderByWithRelationInput
> {
  protected readonly entityName = 'Proposal item';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.proposalItem;
  }

  /** Soft-deletes every live item of a proposal (used when replacing the line items). */
  async softDeleteAll(orgId: string, proposalId: string, db: Db): Promise<void> {
    await db.proposalItem.updateMany({
      where: { organizationId: orgId, proposalId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
  }
}
