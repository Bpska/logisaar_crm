import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../queue/queue.constants';
import type { ScheduledMessageJobData } from './scheduled-messages.service';
import { ScheduledMessagesService } from './scheduled-messages.service';

/** BullMQ worker for delayed `scheduled-messages` jobs (only active with Redis). A no-op if not yet due / already sent. */
@Processor(QUEUE_NAMES.scheduledMessages)
export class ScheduledMessagesProcessor extends WorkerHost {
  constructor(private readonly scheduled: ScheduledMessagesService) {
    super();
  }

  async process(job: Job<ScheduledMessageJobData>): Promise<void> {
    await this.scheduled.processOne(job.data.organizationId, job.data.scheduledMessageId);
  }
}
