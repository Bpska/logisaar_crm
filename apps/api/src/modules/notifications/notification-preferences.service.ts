import { Injectable } from '@nestjs/common';
import type { NotificationPreferencesResponse } from '@logisaar/shared-types';
import type { NotificationPreference } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { Db } from '../../common/prisma/prisma.types';
import type { RequestUser } from '../../common/types/request-user';
import type { UpdateNotificationPreferencesDto } from './dto/notification-preference.dto';
import { toPreferencesView, type PreferenceLike } from './notification-preferences';
import { NotificationPreferencesRepository, type PreferenceInput } from './notification-preferences.repository';

export function toPreferenceLike(row: NotificationPreference): PreferenceLike {
  return { channel: row.channel, notificationType: row.notificationType, enabled: row.enabled, digestFrequency: row.digestFrequency };
}

/** GET/PUT /notifications/preferences: per-user, so no permission beyond authentication. */
@Injectable()
export class NotificationPreferencesService {
  constructor(
    private readonly prefs: NotificationPreferencesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async forUser(orgId: string, userId: string, db?: Db): Promise<PreferenceLike[]> {
    return (await this.prefs.forUser(orgId, userId, db)).map(toPreferenceLike);
  }

  async get(user: RequestUser): Promise<NotificationPreferencesResponse> {
    return toPreferencesView(await this.forUser(user.organizationId, user.id));
  }

  async replace(user: RequestUser, dto: UpdateNotificationPreferencesDto): Promise<NotificationPreferencesResponse> {
    // De-duplicate on (channel, type); the last entry wins.
    const byKey = new Map<string, PreferenceInput>();
    for (const p of dto.preferences) byKey.set(`${p.channel}:${p.notificationType}`, { ...p });
    await this.tx.run(async (db) => {
      const before = await this.forUser(user.organizationId, user.id, db);
      await this.prefs.replaceForUser(user.organizationId, user.id, [...byKey.values()], db);
      const after = await this.forUser(user.organizationId, user.id, db);
      await this.audit.record({ actor: user, action: 'notification_preferences.update', entityType: null, entityId: user.id, before: { preferences: before }, after: { preferences: after } }, db);
    });
    return this.get(user);
  }
}
