import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { NotificationDigestService } from './notification-digest.service';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Runs the daily/weekly email digests hourly (each user is only mailed once their cadence has
 * elapsed, see `isDigestDue`). Self-contained timer, same pattern as InvoiceOverdueScheduler, so it
 * works without Redis; disabled under NODE_ENV=test / NOTIFICATION_DIGEST_DISABLED=true (tests call
 * `NotificationDigestService.run()` directly).
 */
@Injectable()
export class NotificationDigestScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationDigestScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly digests: NotificationDigestService) {}

  static enabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.NODE_ENV !== 'test' && env.NOTIFICATION_DIGEST_DISABLED !== 'true';
  }

  onApplicationBootstrap(): void {
    if (!NotificationDigestScheduler.enabled()) return;
    const run = () => {
      this.digests.runAll().catch((e: unknown) => this.logger.error(`Digest job failed: ${(e as Error).message}`));
    };
    setTimeout(run, 60_000).unref();
    this.timer = setInterval(run, HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
