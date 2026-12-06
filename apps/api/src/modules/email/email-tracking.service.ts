import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Db } from '../../common/prisma/prisma.types';
import { MessagesRepository } from '../comms/comms.repository';
import { EmailEventsRepository, UnsubscribesRepository } from './email-hub.repository';
import { buildUnsubscribeToken, isSafeRedirectUrl } from './lib/tracking';

/** After this many bounces for the same address within the window, it is auto-unsubscribed. */
export const BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD = 3;
const BOUNCE_WINDOW_DAYS = 30;

@Injectable()
export class EmailTrackingService {
  private readonly logger = new Logger(EmailTrackingService.name);

  constructor(
    private readonly events: EmailEventsRepository,
    private readonly messages: MessagesRepository,
    private readonly unsubscribes: UnsubscribesRepository,
    private readonly config: ConfigService,
  ) {}

  private get publicApiUrl(): string {
    const base = this.config.get<string>('API_PUBLIC_URL') || `http://localhost:${this.config.get<string>('API_PORT') ?? '4000'}`;
    return `${base.replace(/\/+$/, '')}/api/v1`;
  }

  private get hmacSecret(): string {
    // ENCRYPTION_KEY is always present (required env var) and never leaves the server, so it
    // doubles as the signing secret for the stateless one-click unsubscribe token.
    return this.config.get<string>('ENCRYPTION_KEY') ?? 'dev-secret';
  }

  pixelUrl(messageId: string): string {
    return `${this.publicApiUrl}/e/${messageId}/pixel.png`;
  }

  clickUrl(messageId: string, targetUrl: string): string {
    return `${this.publicApiUrl}/e/${messageId}/click?url=${encodeURIComponent(targetUrl)}`;
  }

  unsubscribeUrl(orgId: string, email: string): string {
    const token = buildUnsubscribeToken({ orgId, email }, this.hmacSecret);
    return `${this.publicApiUrl}/public/unsubscribe/${token}`;
  }

  /** `GET /e/:messageId/pixel.png` — records an `open` event. Organization is resolved from the message so the route needs no auth. */
  async recordOpen(messageId: string, meta: { ip?: string; userAgent?: string }): Promise<void> {
    const message = await this.findMessageUnscoped(messageId);
    if (!message) return;
    await this.events.create(message.organizationId, {
      messageId,
      type: 'open',
      ip: meta.ip ?? null,
      userAgent: meta.userAgent ?? null,
    });
  }

  /** `GET /e/:messageId/click?url=` — records a `click` event and returns the validated redirect target, or null if unsafe/unknown. */
  async recordClick(messageId: string, url: string | undefined, meta: { ip?: string; userAgent?: string }): Promise<string | null> {
    const message = await this.findMessageUnscoped(messageId);
    if (!message || !url || !isSafeRedirectUrl(url)) return null;
    await this.events.create(message.organizationId, { messageId, type: 'click', url, ip: meta.ip ?? null, userAgent: meta.userAgent ?? null });
    return url;
  }

  /**
   * Records a provider bounce for `messageId` and, once the address has bounced
   * `BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD` times within the last 30 days, auto-suppresses it.
   */
  async recordBounce(orgId: string, messageId: string, toAddress: string, db?: Db): Promise<void> {
    await this.events.create(orgId, { messageId, type: 'bounce' }, db);
    const bounces = await this.events.countRecentBounces(orgId, toAddress, BOUNCE_WINDOW_DAYS, db);
    if (bounces >= BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD && !(await this.unsubscribes.isUnsubscribed(orgId, toAddress, db))) {
      await this.unsubscribes.create(
        orgId,
        {
          email: toAddress.toLowerCase(),
          source: 'bounce_threshold',
          reason: `Auto-suppressed after ${bounces} bounces in ${BOUNCE_WINDOW_DAYS} days`,
          token: buildUnsubscribeToken({ orgId, email: toAddress }, this.hmacSecret),
        },
        db,
      );
      this.logger.warn(`Auto-unsubscribed ${toAddress} after ${bounces} bounces`);
    }
  }

  /** Tracking endpoints are public (no JWT): the message is looked up without an org scope, then its own organizationId is used for every write. */
  private findMessageUnscoped(messageId: string) {
    return this.messages.unscopedFindById(messageId);
  }
}
