import { Injectable } from '@nestjs/common';
import type { Notification, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';
import { tenantScope } from '../../common/repository/soft-delete';

export const NOTIFICATION_SORTABLE = ['createdAt', 'readAt'] as const satisfies readonly (keyof Prisma.NotificationOrderByWithRelationInput)[];

@Injectable()
export class NotificationsRepository extends BaseRepository<
  Notification,
  Prisma.NotificationWhereInput,
  Prisma.NotificationUncheckedCreateInput,
  Prisma.NotificationUncheckedUpdateInput,
  Prisma.NotificationOrderByWithRelationInput
> {
  protected readonly entityName = 'Notification';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.notification;
  }

  markAllRead(orgId: string, userId: string, db?: Db): Promise<Prisma.BatchPayload> {
    return (db ?? this.prisma).notification.updateMany({
      where: tenantScope<Prisma.NotificationWhereInput>(orgId, { userId, readAt: null }),
      data: { readAt: new Date() },
    });
  }

  /** Unread, never-digested notifications of one user created since `since` (digest candidates). */
  pendingForDigest(orgId: string, userId: string, since: Date, db?: Db): Promise<Notification[]> {
    return (db ?? this.prisma).notification.findMany({
      where: tenantScope<Prisma.NotificationWhereInput>(orgId, { userId, readAt: null, digestedAt: null, createdAt: { gte: since } }),
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
  }

  markDigested(orgId: string, userId: string, ids: string[], at: Date, db?: Db): Promise<Prisma.BatchPayload> {
    return (db ?? this.prisma).notification.updateMany({
      where: tenantScope<Prisma.NotificationWhereInput>(orgId, { userId, id: { in: ids }, digestedAt: null }),
      data: { digestedAt: at },
    });
  }
}
