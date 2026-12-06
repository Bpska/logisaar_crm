import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const CLIENT_INCLUDE = {
  company: { select: { id: true, name: true } },
  accountManager: { select: USER_REF_SELECT },
} as const satisfies Prisma.ClientInclude;

export type ClientRow = Prisma.ClientGetPayload<{ include: typeof CLIENT_INCLUDE }>;

export const CLIENT_SORTABLE = [
  'createdAt',
  'updatedAt',
  'name',
  'status',
  'onboardingStage',
  'healthScore',
  'contractStart',
  'contractEnd',
] as const satisfies readonly (keyof Prisma.ClientOrderByWithRelationInput)[];

export const CLIENT_SEARCH_FIELDS = ['name', 'email', 'phone', 'industry'] as const satisfies readonly (keyof Prisma.ClientWhereInput)[];

const OUTSTANDING_INVOICE_STATUSES = ['sent', 'partially_paid', 'overdue'] as const;

@Injectable()
export class ClientsRepository extends BaseRepository<
  ClientRow,
  Prisma.ClientWhereInput,
  Prisma.ClientUncheckedCreateInput,
  Prisma.ClientUncheckedUpdateInput,
  Prisma.ClientOrderByWithRelationInput
> {
  protected readonly entityName = 'Client';
  protected override readonly include = CLIENT_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.client;
  }

  /** Every organization that has at least one live client (for the nightly health-score job). */
  async distinctOrganizationIds(db: Db = this.prisma): Promise<string[]> {
    const rows = await db.client.findMany({ where: { deletedAt: null }, distinct: ['organizationId'], select: { organizationId: true } });
    return rows.map((r) => r.organizationId);
  }

  /**
   * Aggregates for GET /clients/:id/overview. Custom queries in a repository
   * must scope by organizationId + deletedAt themselves (as below), including
   * on related models.
   */
  async overviewStats(orgId: string, clientId: string, db: Db = this.prisma) {
    const live = { organizationId: orgId, deletedAt: null };
    const [projects, openTasks, billed, outstanding, latestMessages, onboardingItems, checklist, lastConversation] =
      await Promise.all([
        db.project.findMany({
          where: { ...live, clientId },
          orderBy: [{ dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
          select: {
            id: true,
            name: true,
            code: true,
            status: true,
            progressPercent: true,
            startDate: true,
            dueDate: true,
            completedAt: true,
            budget: true,
            _count: { select: { tasks: { where: { deletedAt: null, status: { not: 'done' } } } } },
          },
        }),
        db.task.count({ where: { ...live, status: { not: 'done' }, project: { ...live, clientId } } }),
        db.invoice.aggregate({
          where: { ...live, clientId, status: { notIn: ['draft', 'void'] } },
          _sum: { total: true, amountPaid: true },
        }),
        db.invoice.aggregate({
          where: { ...live, clientId, status: { in: [...OUTSTANDING_INVOICE_STATUSES] } },
          _sum: { balanceDue: true },
        }),
        db.message.findMany({
          where: { ...live, conversation: { ...live, clientId } },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: {
            id: true,
            conversationId: true,
            channel: true,
            direction: true,
            status: true,
            subject: true,
            body: true,
            createdAt: true,
          },
        }),
        db.onboardingItem.findMany({
          where: { ...live, checklist: { ...live, clientId } },
          select: { status: true },
        }),
        db.onboardingChecklist.findFirst({
          where: { ...live, clientId },
          orderBy: { createdAt: 'desc' },
          select: { stage: true },
        }),
        db.conversation.aggregate({ where: { ...live, clientId }, _max: { lastMessageAt: true } }),
      ]);
    return { projects, openTasks, billed, outstanding, latestMessages, onboardingItems, checklist, lastConversation };
  }

  /**
   * Cheap aggregates feeding `computeHealthScore()` (see `lib/health-score.ts`).
   * Scoped to org + client; every related model is additionally filtered by `deletedAt: null`.
   */
  async healthFactors(orgId: string, clientId: string, db: Db = this.prisma) {
    const live = { organizationId: orgId, deletedAt: null };
    const [lastMessage, lastActivity, overdueTaskCount, overdueInvoiceCount, recentInbound] = await Promise.all([
      db.message.findFirst({ where: { ...live, conversation: { ...live, clientId } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      db.activityLog.findFirst({ where: { ...live, entityType: 'client', entityId: clientId }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
      db.task.count({ where: { ...live, status: { not: 'done' }, dueDate: { lt: new Date() }, project: { ...live, clientId } } }),
      db.invoice.count({ where: { ...live, clientId, status: 'overdue' } }),
      // Last 20 inbound messages with their conversation, to pair each with the next outbound reply.
      db.message.findMany({
        where: { ...live, direction: 'inbound', conversation: { ...live, clientId } },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          createdAt: true,
          conversationId: true,
          conversation: {
            select: { messages: { where: { ...live, direction: 'outbound' }, orderBy: { createdAt: 'asc' }, take: 50, select: { createdAt: true } } },
          },
        },
      }),
    ]);

    const replyGapsMs: number[] = [];
    for (const inbound of recentInbound) {
      const nextReply = inbound.conversation.messages.find((m) => m.createdAt > inbound.createdAt);
      if (nextReply) replyGapsMs.push(nextReply.createdAt.getTime() - inbound.createdAt.getTime());
    }
    const avgResponseHours = replyGapsMs.length ? replyGapsMs.reduce((a, b) => a + b, 0) / replyGapsMs.length / 3_600_000 : null;

    const lastTs = [lastMessage?.createdAt, lastActivity?.createdAt].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
    const daysSinceLastActivity = lastTs ? Math.floor((Date.now() - lastTs.getTime()) / 86_400_000) : null;

    return { daysSinceLastActivity, overdueTaskCount, overdueInvoiceCount, avgResponseHours };
  }

  /**
   * Reassigns a source client's projects, invoices, contacts and conversations to `targetId`,
   * returning how many rows of each moved. Caller soft-deletes the source afterwards.
   */
  async reassignForMerge(orgId: string, sourceId: string, targetId: string, db: Db) {
    const live = { organizationId: orgId, deletedAt: null };
    const [projects, invoices, contacts, conversations] = await Promise.all([
      db.project.updateMany({ where: { ...live, clientId: sourceId }, data: { clientId: targetId } }),
      db.invoice.updateMany({ where: { ...live, clientId: sourceId }, data: { clientId: targetId } }),
      db.contact.updateMany({ where: { ...live, clientId: sourceId }, data: { clientId: targetId } }),
      db.conversation.updateMany({ where: { ...live, clientId: sourceId }, data: { clientId: targetId } }),
    ]);
    return { movedProjects: projects.count, movedInvoices: invoices.count, movedContacts: contacts.count, movedConversations: conversations.count };
  }
}

export type ClientOverviewStats = Awaited<ReturnType<ClientsRepository['overviewStats']>>;
export type ClientHealthFactors = Awaited<ReturnType<ClientsRepository['healthFactors']>>;
