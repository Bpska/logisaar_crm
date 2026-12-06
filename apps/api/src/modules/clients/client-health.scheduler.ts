import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ClientHealthService } from './client-health.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Recomputes every client's health score nightly. Same self-contained-timer shape as
 * `InvoiceOverdueScheduler` (works with or without Redis); disabled under
 * NODE_ENV=test / CLIENT_HEALTH_JOB_DISABLED=true so tests stay deterministic
 * (call `ClientHealthService.recalculate()` directly there).
 */
@Injectable()
export class ClientHealthScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ClientHealthScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly health: ClientHealthService) {}

  static enabled(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.NODE_ENV !== 'test' && env.CLIENT_HEALTH_JOB_DISABLED !== 'true';
  }

  onApplicationBootstrap(): void {
    if (!ClientHealthScheduler.enabled()) return;
    const run = () => {
      this.health.recalculateEverywhere().catch((e: unknown) => this.logger.error(`Health score job failed: ${(e as Error).message}`));
    };
    setTimeout(run, 30_000).unref();
    this.timer = setInterval(run, DAY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
