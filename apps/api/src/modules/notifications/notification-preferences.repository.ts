import { Injectable } from '@nestjs/common';
import type { DigestFrequency, NotificationChannel, NotificationPreference, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';
import { softDeleteData, tenantScope } from '../../common/repository/soft-delete';

export interface PreferenceInput {
  channel: NotificationChannel;
  notificationType: string;
  enabled: boolean;
  digestFrequency: DigestFrequency;
}

/** `notification_preferences`: one row per (user, channel, notificationType|'all'). */
@Injectable()
export class NotificationPreferencesRepository extends BaseRepository<
  NotificationPreference,
  Prisma.NotificationPreferenceWhereInput,
  Prisma.NotificationPreferenceUncheckedCreateInput,
  Prisma.NotificationPreferenceUncheckedUpdateInput,
  Prisma.NotificationPreferenceOrderByWithRelationInput
> {
  protected readonly entityName = 'Notification preference';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.notificationPreference;
  }

  forUser(orgId: string, userId: string, db?: Db): Promise<NotificationPreference[]> {
    return this.findMany(orgId, { where: { userId }, orderBy: [{ channel: 'asc' }, { notificationType: 'asc' }] }, db);
  }

  /**
   * Full replace of a user's preferences: upserts every given row (reviving a soft-deleted one on
   * the same unique key) and soft-deletes the user's rows that are not in the list.
   */
  async replaceForUser(orgId: string, userId: string, rows: readonly PreferenceInput[], db?: Db): Promise<void> {
    const client = db ?? this.prisma;
    for (const r of rows) {
      await client.notificationPreference.upsert({
        where: { organizationId_userId_channel_notificationType: { organizationId: orgId, userId, channel: r.channel, notificationType: r.notificationType } },
        create: { organizationId: orgId, userId, ...r },
        update: { enabled: r.enabled, digestFrequency: r.digestFrequency, deletedAt: null },
      });
    }
    const keep = rows.map((r) => ({ channel: r.channel, notificationType: r.notificationType }));
    await client.notificationPreference.updateMany({
      where: tenantScope<Prisma.NotificationPreferenceWhereInput>(orgId, { userId, ...(keep.length ? { NOT: { OR: keep } } : {}) }),
      data: softDeleteData(),
    });
  }

  /** Cross-tenant (system job): active users with at least one enabled email preference on this cadence. */
  digestRecipients(cadence: DigestFrequency, db?: Db): Promise<{ organizationId: string; userId: string }[]> {
    return (db ?? this.prisma).notificationPreference.findMany({
      where: { channel: 'email', enabled: true, digestFrequency: cadence, deletedAt: null, user: { deletedAt: null, status: 'active' } },
      select: { organizationId: true, userId: true },
      distinct: ['organizationId', 'userId'],
    });
  }

  /** Most recent digest of this cadence sent to the user (tracked on their email rows of that cadence). */
  async lastDigestAt(orgId: string, userId: string, cadence: DigestFrequency, db?: Db): Promise<Date | null> {
    const agg = await (db ?? this.prisma).notificationPreference.aggregate({
      where: tenantScope<Prisma.NotificationPreferenceWhereInput>(orgId, { userId, channel: 'email', digestFrequency: cadence }),
      _max: { lastDigestAt: true },
    });
    return agg._max.lastDigestAt;
  }

  async markDigestSent(orgId: string, userId: string, cadence: DigestFrequency, at: Date, db?: Db): Promise<void> {
    await (db ?? this.prisma).notificationPreference.updateMany({
      where: tenantScope<Prisma.NotificationPreferenceWhereInput>(orgId, { userId, channel: 'email', digestFrequency: cadence }),
      data: { lastDigestAt: at },
    });
  }

  /** Recipient details for outbound notification email (active users only). */
  recipient(orgId: string, userId: string, db?: Db): Promise<{ email: string; name: string } | null> {
    return (db ?? this.prisma).user.findFirst({
      where: { id: userId, organizationId: orgId, deletedAt: null, status: 'active' },
      select: { email: true, name: true },
    });
  }
}
