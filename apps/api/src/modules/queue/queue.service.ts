import { Logger } from '@nestjs/common';
import type { JobsOptions, Queue } from 'bullmq';
import type { QueueName } from './queue.constants';

/**
 * Single entry point for enqueuing background jobs. When Redis is disabled
 * (REDIS_URL empty or NODE_ENV=test) jobs are dropped with a debug log, so
 * callers never need to branch on it.
 */
export class QueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(private readonly queues: Map<QueueName, Queue> | null) {}

  get enabled(): boolean {
    return this.queues !== null;
  }

  async add<T extends object>(queue: QueueName, jobName: string, data: T, opts?: JobsOptions): Promise<string | null> {
    if (!this.queues) {
      this.logger.debug(`Queue disabled; dropping ${queue}:${jobName}`);
      return null;
    }
    const q = this.queues.get(queue);
    if (!q) throw new Error(`Unknown queue ${queue}`);
    const job = await q.add(jobName, data, { removeOnComplete: 1000, removeOnFail: 5000, attempts: 3, backoff: { type: 'exponential', delay: 5000 }, ...opts });
    return job.id ?? null;
  }
}
