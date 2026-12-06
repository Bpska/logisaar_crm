import { Module } from '@nestjs/common';
import { WebhooksLogController } from './webhooks-log.controller';
import { WebhooksLogService } from './webhooks-log.service';

@Module({
  controllers: [WebhooksLogController],
  providers: [WebhooksLogService],
})
export class WebhooksLogModule {}
