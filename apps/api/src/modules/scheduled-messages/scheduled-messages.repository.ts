import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const SCHEDULED_MESSAGE_INCLUDE = { createdBy: { select: USER_REF_SELECT } } as const satisfies Prisma.ScheduledMessageInclude;
export type ScheduledMessageRow = Prisma.ScheduledMessageGetPayload<{ include: typeof SCHEDULED_MESSAGE_INCLUDE }>;
export const SCHEDULED_MESSAGE_SORTABLE = ['scheduledFor', 'createdAt', 'status', 'channel', 'sentAt'] as const satisfies readonly (keyof Prisma.ScheduledMessageOrderByWithRelationInput)[];
export const SCHEDULED_MESSAGE_SEARCH_FIELDS = ['toAddress', 'subject', 'body'] as const satisfies readonly (keyof Prisma.ScheduledMessageWhereInput)[];

/** A message stuck in `processing` this long is assumed to belong to a crashed worker and is retried. */
export const STALE_PROCESSING_MS = 10 * 60_000;

@Injectable()
export class ScheduledMessagesRepository extends BaseRepository<
  ScheduledMessageRow,
  Prisma.ScheduledMessageWhereInput,
  Prisma.ScheduledMessageUncheckedCreateInput,
  Prisma.ScheduledMessageUncheckedUpdateInput,
  Prisma.ScheduledMessageOrderByWithRelationInput
> {
  protected readonly entityName = 'Scheduled message';
  protected override readonly include = SCHEDULED_MESSAGE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.scheduledMessage;
  }

  /** Cross-tenant dispatcher scan (uses the `(status, scheduled_for)` index). */
  findDue(now: Date, limit = 50, db: Db = this.prisma) {
    return db.scheduledMessage.findMany({
      where: {
        deletedAt: null,
        OR: [
          { status: 'pending', scheduledFor: { lte: now } },
          { status: 'processing', updatedAt: { lt: new Date(now.getTime() - STALE_PROCESSING_MS) } },
        ],
      },
      select: { id: true, organizationId: true },
      orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }],
      take: limit,
    });
  }

  /** Atomic claim: exactly one worker moves a due message to `processing`. */
  async claim(orgId: string, id: string, now: Date, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.scheduledMessage.updateMany({
      where: {
        id,
        organizationId: orgId,
        deletedAt: null,
        OR: [
          { status: 'pending', scheduledFor: { lte: now } },
          { status: 'processing', updatedAt: { lt: new Date(now.getTime() - STALE_PROCESSING_MS) } },
        ],
      },
      data: { status: 'processing', attempts: { increment: 1 } },
    });
    return count === 1;
  }

  /** Pending -> cancelled, atomically. */
  async cancelPending(orgId: string, id: string, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.scheduledMessage.updateMany({
      where: { id, organizationId: orgId, deletedAt: null, status: 'pending' },
      data: { status: 'cancelled' },
    });
    return count === 1;
  }
}
