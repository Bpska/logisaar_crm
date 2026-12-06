import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../queue/queue.constants';
import type { AutomationJobData } from './automation.types';
import { AutomationsService } from './automations.service';

/** BullMQ worker for the `automations` queue (only active when Redis is configured). */
@Processor(QUEUE_NAMES.automations)
export class AutomationsProcessor extends WorkerHost {
  constructor(private readonly automations: AutomationsService) {
    super();
  }

  async process(job: Job<AutomationJobData>): Promise<void> {
    await this.automations.executeRun(job.data);
  }
}
