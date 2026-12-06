import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiHeader, ApiOkResponse, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import type { WebhookOutcome } from './whatsapp-webhook.service';
import { WhatsappWebhookService } from './whatsapp-webhook.service';

/**
 * Meta WhatsApp Cloud API webhook. Public (no JWT) and exempt from throttling: authenticity comes from
 * the verify token (GET) and the HMAC-SHA256 `X-Hub-Signature-256` of the raw body (POST).
 */
@ApiTags('webhooks')
@Public()
@SkipThrottle()
@Controller('webhooks/whatsapp')
export class WhatsappWebhookController {
  constructor(private readonly webhook: WhatsappWebhookService) {}

  @Get()
  @ApiOperation({ summary: 'Meta subscription handshake (hub.verify_token vs WHATSAPP_VERIFY_TOKEN)' })
  @ApiQuery({ name: 'hub.mode', required: false })
  @ApiQuery({ name: 'hub.verify_token', required: false })
  @ApiQuery({ name: 'hub.challenge', required: false })
  verify(@Query('hub.mode') mode?: string, @Query('hub.verify_token') token?: string, @Query('hub.challenge') challenge?: string): string {
    return this.webhook.verifyChallenge(mode, token, challenge);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ summary: 'Delivery receipts and inbound messages (idempotent; signature verified)' })
  @ApiHeader({ name: 'X-Hub-Signature-256', required: true })
  @ApiOkResponse({ description: 'Always acknowledged once the signature is valid' })
  receive(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Body() payload: unknown,
  ): Promise<WebhookOutcome> {
    return this.webhook.handle(req.rawBody, signature, payload, req.headers);
  }
}

