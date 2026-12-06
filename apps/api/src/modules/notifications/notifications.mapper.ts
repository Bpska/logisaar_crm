import type { Notification } from '@prisma/client';
import { isoOrNull, jsonObject } from '../../common/mapping/serialize';
import type { NotificationResponseDto } from './dto/notification.dto';

export function toNotificationDto(row: Notification): NotificationResponseDto {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    entityType: row.entityType,
    entityId: row.entityId,
    data: jsonObject(row.data),
    readAt: isoOrNull(row.readAt),
    digestedAt: isoOrNull(row.digestedAt),
    createdAt: row.createdAt.toISOString(),
  };
}
