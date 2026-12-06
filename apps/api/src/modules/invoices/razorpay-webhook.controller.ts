import { Body, Controller, Headers, HttpCode, Post, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import type { RazorpayWebhookOutcome } from './razorpay-webhook.service';
import { RazorpayWebhookService } from './razorpay-webhook.service';

/** Razorpay webhook. Public (no JWT); authenticity comes from `X-Razorpay-Signature`. */
@ApiTags('webhooks')
@Public()
@SkipThrottle()
@Controller('webhooks/razorpay')
export class RazorpayWebhookController {
  constructor(private readonly webhook: RazorpayWebhookService) {}

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'payment_link.paid / payment.captured (idempotent; signature verified)' })
  @ApiHeader({ name: 'X-Razorpay-Signature', required: true })
  @ApiOkResponse({ description: 'Always acknowledged once the signature is valid' })
  receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-razorpay-signature') signature: string | undefined,
    @Headers('x-razorpay-event-id') eventId: string | undefined,
    @Body() payload: unknown,
  ): Promise<RazorpayWebhookOutcome> {
    return this.webhook.handle(req.rawBody, signature, payload, eventId ?? null);
  }
}
