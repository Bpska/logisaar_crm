import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ScheduledMessagesService } from './scheduled-messages.service';

const POLL_MS = 30_000;

/**
 * Polls for due scheduled messages. Works with or without Redis (a plain interval, with an atomic DB
 * claim so concurrent instances never double-send). Disabled under NODE_ENV=test, where tests call
 * `ScheduledMessagesService.processDue()` directly.
 */
@Injectable()
export class ScheduledMessagesDispatcher implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ScheduledMessagesDispatcher.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly scheduled: ScheduledMessagesService) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), POLL_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.scheduled.processDue();
    } catch (e) {
      this.logger.error(`Scheduled message poll failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
