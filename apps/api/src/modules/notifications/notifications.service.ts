import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { EntityType, NotificationType, Prisma } from '@prisma/client';
import { buildListArgs, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import type { RequestUser } from '../../common/types/request-user';
import type { ListNotificationsQueryDto, NotificationResponseDto } from './dto/notification.dto';
import { NotificationMailerService } from './notification-mailer.service';
import { planDelivery, type DeliveryPlan } from './notification-preferences';
import { NotificationPreferencesRepository } from './notification-preferences.repository';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsGateway } from './notifications.gateway';
import { toNotificationDto } from './notifications.mapper';
import { NOTIFICATION_SORTABLE, NotificationsRepository } from './notifications.repository';

export interface CreateNotificationInput {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body?: string;
  /** Frontend route, e.g. `/leads/<id>`. */
  link?: string;
  entityType?: EntityType;
  entityId?: string;
  data?: Prisma.InputJsonObject;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly gateway: NotificationsGateway,
    private readonly preferences: NotificationPreferencesService,
    private readonly preferenceRows: NotificationPreferencesRepository,
    private readonly mailer: NotificationMailerService,
  ) {}

  /**
   * Persists a notification and delivers it per the recipient's preferences. The in-app row is
   * ALWAYS stored (the bell/inbox reads it); the Socket.IO push (`notification` event to room
   * `user:<id>`) happens unless in-app is disabled for this type; email goes out now only for an
   * `immediate` email preference (daily/weekly ones are batched by NotificationDigestService).
   * Call it AFTER your transaction commits, so clients are never told about rolled-back rows.
   */
  async create(input: CreateNotificationInput, db?: Db): Promise<NotificationResponseDto> {
    const { organizationId, ...data } = input;
    const row = await this.notifications.create(organizationId, { ...data, data: data.data ?? {} }, db);
    const dto = toNotificationDto(row);
    const plan = await this.planFor(organizationId, input.userId, input.type, db);
    if (plan.realtime) this.gateway.emitToUser(input.userId, dto);
    if (plan.immediate.length) this.dispatchImmediate(organizationId, input.userId, plan, dto);
    return dto;
  }

  /** Preferences never block a notification: on lookup failure fall back to the defaults (in-app only). */
  private async planFor(orgId: string, userId: string, type: NotificationType, db?: Db): Promise<DeliveryPlan> {
    try {
      return planDelivery(await this.preferences.forUser(orgId, userId, db), type);
    } catch (e) {
      this.logger.warn(`Preference lookup failed for user ${userId}: ${(e as Error).message}`);
      return planDelivery([], type);
    }
  }

  /**
   * Fire-and-forget external delivery (never fails the caller). Email is wired; whatsapp/push
   * preferences are stored and resolved but have no internal-alert transport yet.
   */
  private dispatchImmediate(orgId: string, userId: string, plan: DeliveryPlan, dto: NotificationResponseDto): void {
    for (const channel of plan.immediate) {
      if (channel !== 'email') {
        this.logger.debug(`No ${channel} transport for internal notifications yet; skipped ${dto.id}`);
        continue;
      }
      void this.preferenceRows
        .recipient(orgId, userId)
        .then((to) => (to ? this.mailer.sendImmediate(to, dto) : false))
        .catch((e: unknown) => this.logger.error(`Immediate email for ${dto.id} failed: ${(e as Error).message}`));
    }
  }

  async list(user: RequestUser, query: ListNotificationsQueryDto): Promise<PaginatedResponse<NotificationResponseDto>> {
    const where: Prisma.NotificationWhereInput = { userId: user.id, ...(query.unread ? { readAt: null } : {}) };
    const { rows, total } = await this.notifications.findPage(user.organizationId, {
      where,
      ...buildListArgs(query, { sortable: NOTIFICATION_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toNotificationDto), total, query);
  }

  async unreadCount(user: RequestUser): Promise<{ count: number }> {
    return { count: await this.notifications.count(user.organizationId, { userId: user.id, readAt: null }) };
  }

  async markRead(user: RequestUser, id: string): Promise<NotificationResponseDto> {
    // Scope by owner as well as tenant: users can only touch their own notifications.
    const row = await this.notifications.findFirst(user.organizationId, { id, userId: user.id });
    if (!row) return this.notFound(id);
    if (row.readAt) return toNotificationDto(row);
    return toNotificationDto(await this.notifications.update(user.organizationId, id, { readAt: new Date() }));
  }

  async markAllRead(user: RequestUser): Promise<{ updated: number }> {
    const { count } = await this.notifications.markAllRead(user.organizationId, user.id);
    return { updated: count };
  }

  private notFound(id: string): never {
    throw new NotFoundException({ message: 'Notification not found', details: { id } });
  }
}
