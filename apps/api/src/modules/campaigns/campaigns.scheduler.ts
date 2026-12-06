import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { CampaignsService } from './campaigns.service';

const POLL_MS = 30_000;

/**
 * Starts scheduled campaigns when they fall due. A plain interval keeps it independent of Redis;
 * `runDueCampaigns` claims each campaign atomically so several API instances never double-send.
 * Disabled under NODE_ENV=test (tests call `runDueCampaigns` directly).
 */
@Injectable()
export class CampaignsScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CampaignsScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly campaigns: CampaignsService) {}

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
      await this.campaigns.runDueCampaigns();
    } catch (e) {
      this.logger.error(`Campaign scheduler tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
