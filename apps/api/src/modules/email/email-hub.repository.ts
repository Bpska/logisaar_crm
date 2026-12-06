import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Email events (open / click / bounce / complaint / unsubscribe)
// ---------------------------------------------------------------------------

export type EmailEventRow = Prisma.EmailEventGetPayload<object>;
export const EMAIL_EVENT_SORTABLE = ['at', 'createdAt', 'type'] as const satisfies readonly (keyof Prisma.EmailEventOrderByWithRelationInput)[];

@Injectable()
export class EmailEventsRepository extends BaseRepository<
  EmailEventRow,
  Prisma.EmailEventWhereInput,
  Prisma.EmailEventUncheckedCreateInput,
  Prisma.EmailEventUncheckedUpdateInput,
  Prisma.EmailEventOrderByWithRelationInput
> {
  protected readonly entityName = 'Email event';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.emailEvent;
  }

  /** Bounce events recorded for this address in the last `windowDays` days (any message). */
  async countRecentBounces(orgId: string, toAddress: string, windowDays: number, db?: Db): Promise<number> {
    const prisma = db ?? this.prisma;
    return prisma.emailEvent.count({
      where: {
        organizationId: orgId,
        type: 'bounce',
        at: { gte: new Date(Date.now() - windowDays * 86_400_000) },
        message: { toAddress: { equals: toAddress, mode: 'insensitive' } },
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Unsubscribe / suppression list
// ---------------------------------------------------------------------------

export type UnsubscribeRow = Prisma.UnsubscribeGetPayload<object>;
export const UNSUBSCRIBE_SORTABLE = ['at', 'createdAt', 'email'] as const satisfies readonly (keyof Prisma.UnsubscribeOrderByWithRelationInput)[];
export const UNSUBSCRIBE_SEARCH_FIELDS = ['email', 'reason'] as const satisfies readonly (keyof Prisma.UnsubscribeWhereInput)[];

@Injectable()
export class UnsubscribesRepository extends BaseRepository<
  UnsubscribeRow,
  Prisma.UnsubscribeWhereInput,
  Prisma.UnsubscribeUncheckedCreateInput,
  Prisma.UnsubscribeUncheckedUpdateInput,
  Prisma.UnsubscribeOrderByWithRelationInput
> {
  protected readonly entityName = 'Unsubscribe';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.unsubscribe;
  }

  findByEmail(orgId: string, email: string, db?: Db): Promise<UnsubscribeRow | null> {
    return this.findFirst(orgId, { email: { equals: email, mode: 'insensitive' } } as Prisma.UnsubscribeWhereInput, db);
  }

  async isUnsubscribed(orgId: string, email: string, db?: Db): Promise<boolean> {
    return (await this.findByEmail(orgId, email, db)) !== null;
  }
}
