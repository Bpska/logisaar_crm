import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { EmailSequencesService } from './email-sequences.service';

const POLL_MS = 60_000;

/** Polls for due sequence steps. Same plain-interval pattern as ScheduledMessagesDispatcher / CampaignsScheduler. Disabled under NODE_ENV=test. */
@Injectable()
export class EmailSequencesScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(EmailSequencesScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly sequences: EmailSequencesService) {}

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
      await this.sequences.processDue();
    } catch (e) {
      this.logger.error(`Email sequence poll failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
