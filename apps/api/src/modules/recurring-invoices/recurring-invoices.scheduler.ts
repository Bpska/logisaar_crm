import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { RecurringInvoicesService } from './recurring-invoices.service';

const TEN_MIN_MS = 10 * 60 * 1000;

/** Generates due recurring invoices every 10 minutes (idempotent: nextRunAt advances under a row lock). Disabled under NODE_ENV=test. */
@Injectable()
export class RecurringInvoicesScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RecurringInvoicesScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly recurring: RecurringInvoicesService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test' || process.env.INVOICE_JOBS_DISABLED === 'true') return;
    const run = () => {
      this.recurring.processDue().catch((e: unknown) => this.logger.error(`Recurring job failed: ${(e as Error).message}`));
    };
    setTimeout(run, 30_000).unref();
    this.timer = setInterval(run, TEN_MIN_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
