import { Injectable, Logger } from '@nestjs/common';
import { DIGEST_CADENCES, DIGEST_PERIOD_MS, isDigestDue, renderDigestEmail, selectDigestItems, type DigestCadence } from './notification-preferences';
import { NotificationMailerService } from './notification-mailer.service';
import { NotificationPreferencesRepository } from './notification-preferences.repository';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationsRepository } from './notifications.repository';

export interface DigestRunResult {
  cadence: DigestCadence;
  usersConsidered: number;
  digestsSent: number;
  notificationsDigested: number;
}

/**
 * Email digests: for each user whose email preference (channel-wide or per type) is daily/weekly,
 * batches their unread, not-yet-digested notifications of that cadence into one email via
 * `NotificationMailerService`, then stamps `notifications.digested_at` so nothing is sent twice.
 * Driven hourly by NotificationDigestScheduler; idempotent within a period.
 */
@Injectable()
export class NotificationDigestService {
  private readonly logger = new Logger(NotificationDigestService.name);

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly prefsRepo: NotificationPreferencesRepository,
    private readonly prefs: NotificationPreferencesService,
    private readonly mailer: NotificationMailerService,
  ) {}

  async runAll(now: Date = new Date()): Promise<DigestRunResult[]> {
    const results: DigestRunResult[] = [];
    for (const cadence of DIGEST_CADENCES) results.push(await this.run(cadence, now));
    return results;
  }

  async run(cadence: DigestCadence, now: Date = new Date()): Promise<DigestRunResult> {
    const recipients = await this.prefsRepo.digestRecipients(cadence);
    const result: DigestRunResult = { cadence, usersConsidered: recipients.length, digestsSent: 0, notificationsDigested: 0 };
    for (const { organizationId, userId } of recipients) {
      try {
        const sent = await this.runForUser(organizationId, userId, cadence, now);
        if (sent > 0) {
          result.digestsSent++;
          result.notificationsDigested += sent;
        }
      } catch (e) {
        this.logger.error(`Digest (${cadence}) for user ${userId} failed: ${(e as Error).message}`);
      }
    }
    return result;
  }

  /** Returns how many notifications went out in this user's digest (0 = nothing sent). */
  async runForUser(orgId: string, userId: string, cadence: DigestCadence, now: Date = new Date()): Promise<number> {
    const last = await this.prefsRepo.lastDigestAt(orgId, userId, cadence);
    if (!isDigestDue(last, cadence, now)) return 0;
    const recipient = await this.prefsRepo.recipient(orgId, userId);
    if (!recipient) return 0;
    // First digest covers one period back; later ones everything since the previous digest.
    const since = last ?? new Date(now.getTime() - DIGEST_PERIOD_MS[cadence]);
    const [prefs, pending] = await Promise.all([this.prefs.forUser(orgId, userId), this.notifications.pendingForDigest(orgId, userId, since)]);
    const items = selectDigestItems(pending, prefs, cadence);
    if (items.length === 0) return 0;
    await this.mailer.sendDigest(recipient, renderDigestEmail({ name: recipient.name, cadence, items, webUrl: this.mailer.webUrl }));
    await this.notifications.markDigested(orgId, userId, items.map((i) => i.id), now);
    await this.prefsRepo.markDigestSent(orgId, userId, cadence, now);
    return items.length;
  }
}
