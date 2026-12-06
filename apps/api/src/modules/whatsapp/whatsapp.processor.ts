import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { QUEUE_NAMES } from '../queue/queue.constants';
import type { WhatsappJobData } from './whatsapp.service';
import { WhatsappService } from './whatsapp.service';

/** BullMQ worker for the `whatsapp` queue (only active when Redis is configured). */
@Processor(QUEUE_NAMES.whatsapp)
export class WhatsappProcessor extends WorkerHost {
  constructor(private readonly whatsapp: WhatsappService) {
    super();
  }

  async process(job: Job<WhatsappJobData>): Promise<void> {
    const final = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    await this.whatsapp.deliver(job.data, final);
  }
}
