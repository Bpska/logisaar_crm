import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ScheduledReportsService } from './scheduled-reports.service';

const POLL_MS = 60_000;

/**
 * Polls for due scheduled reports. Same plain-interval pattern as EmailSequencesScheduler /
 * CampaignsScheduler; multi-instance safety comes from ScheduledReportsRepository.claim().
 * Disabled under NODE_ENV=test (e2e specs call `tick()` / `processDue()` directly).
 */
@Injectable()
export class ScheduledReportsScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ScheduledReportsScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly scheduled: ScheduledReportsService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now: Date = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      return await this.scheduled.processDue(now);
    } catch (e) {
      this.logger.error(`Scheduled report poll failed: ${(e as Error).message}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
