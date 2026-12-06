import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { LeadRemindersService } from './lead-reminders.service';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Flags overdue follow-ups shortly after boot and then hourly (each reminder is flagged once, so
 * the effective cadence is "daily per reminder"). Same self-contained timer pattern as the invoice
 * overdue job; disabled under NODE_ENV=test or LEAD_JOBS_DISABLED=true (call flagOverdue() there).
 */
@Injectable()
export class LeadOverdueScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LeadOverdueScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly reminders: LeadRemindersService) {}

  static enabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.NODE_ENV !== 'test' && env.LEAD_JOBS_DISABLED !== 'true';
  }

  onApplicationBootstrap(): void {
    if (!LeadOverdueScheduler.enabled()) return;
    const run = () => {
      this.reminders.flagOverdue().catch((e: unknown) => this.logger.error(`Lead overdue job failed: ${(e as Error).message}`));
    };
    setTimeout(run, 20_000).unref();
    this.timer = setInterval(run, HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
