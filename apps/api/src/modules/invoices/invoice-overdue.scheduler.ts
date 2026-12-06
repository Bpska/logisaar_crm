import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { InvoicesService } from './invoices.service';

const HOUR_MS = 60 * 60 * 1000;

/**
 * Marks overdue invoices on boot and then hourly (cheap, idempotent: a daily cadence is
 * achieved because an invoice only flips once). Self-contained timer so it works with or
 * without Redis, and is disabled under NODE_ENV=test / INVOICE_JOBS_DISABLED=true so tests
 * stay deterministic (call `InvoicesService.markOverdue()` directly there).
 */
@Injectable()
export class InvoiceOverdueScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InvoiceOverdueScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly invoices: InvoicesService) {}

  static enabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.NODE_ENV !== 'test' && env.INVOICE_JOBS_DISABLED !== 'true';
  }

  onApplicationBootstrap(): void {
    if (!InvoiceOverdueScheduler.enabled()) return;
    const run = () => {
      this.invoices.markOverdue().catch((e: unknown) => this.logger.error(`Overdue job failed: ${(e as Error).message}`));
    };
    setTimeout(run, 15_000).unref();
    this.timer = setInterval(run, HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
