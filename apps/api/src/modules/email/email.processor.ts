import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../queue/queue.constants';
import type { EmailJobData } from './email.service';
import { EmailService } from './email.service';

/** BullMQ worker for the `email` queue (only active when Redis is configured). */
@Processor(QUEUE_NAMES.email)
export class EmailProcessor extends WorkerHost {
  constructor(private readonly email: EmailService) {
    super();
  }

  async process(job: Job<EmailJobData>): Promise<void> {
    const final = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    await this.email.deliver(job.data, final);
  }
}
