import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import type { InboundEmailPayload } from './inbound-email-webhook.service';
import { InboundEmailWebhookService } from './inbound-email-webhook.service';

/**
 * Provider-agnostic inbound email webhook. A Resend/Postmark/SES inbound-parse webhook would be
 * adapted to `InboundEmailPayload` before forwarding here. Authenticity: shared secret header
 * (`X-Webhook-Secret`, matched against `EMAIL_INBOUND_WEBHOOK_SECRET`), idempotent via webhooks_log.
 */
@ApiTags('webhooks')
@Public()
@SkipThrottle()
@Controller('webhooks/email-inbound')
export class InboundEmailWebhookController {
  constructor(private readonly webhook: InboundEmailWebhookService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Inbound email reply -> threaded into the matching conversation (idempotent)' })
  @ApiHeader({ name: 'X-Webhook-Secret', required: true })
  receive(
    @Body() payload: InboundEmailPayload,
    @Headers('x-webhook-secret') secret: string | undefined,
  ): Promise<{ status: 'processed' | 'ignored' | 'duplicate' }> {
    return this.webhook.handle(payload, secret);
  }
}
