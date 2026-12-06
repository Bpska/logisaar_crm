import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { OnboardingPublicLinkService } from './onboarding-public-link.service';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** "Nearing" = due within 2 days (also catches anything already overdue). */
const WITHIN_MS = 2 * DAY_MS;
/** Never re-remind the same client more than once a day. */
const THROTTLE_MS = DAY_MS;

/**
 * Emails clients with pending onboarding items due soon/overdue. Same self-contained
 * timer shape as `InvoiceOverdueScheduler`; disabled under NODE_ENV=test /
 * ONBOARDING_REMINDER_JOB_DISABLED=true (call `OnboardingPublicLinkService.sendDueReminders()`
 * directly in tests).
 */
@Injectable()
export class OnboardingReminderScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OnboardingReminderScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly publicLinks: OnboardingPublicLinkService) {}

  static enabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.NODE_ENV !== 'test' && env.ONBOARDING_REMINDER_JOB_DISABLED !== 'true';
  }

  onApplicationBootstrap(): void {
    if (!OnboardingReminderScheduler.enabled()) return;
    const run = () => {
      this.publicLinks
        .sendDueReminders(WITHIN_MS, THROTTLE_MS)
        .catch((e: unknown) => this.logger.error(`Onboarding reminder job failed: ${(e as Error).message}`));
    };
    setTimeout(run, 45_000).unref();
    this.timer = setInterval(run, HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
