import { Body, Controller, Get, Headers, HttpCode, Post, Query, Req } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import type { LeadWebhookOutcome } from './lead-webhooks.service';
import { LeadWebhooksService } from './lead-webhooks.service';

/**
 * Public lead-capture webhooks. Authenticity: shared secret header (website), Meta
 * X-Hub-Signature-256 + verify token (Meta), google_key in the body (Google).
 * Optional `?org=<slug>` routes to an organization (default: the oldest organization).
 */
@ApiTags('webhooks')
@Public()
@SkipThrottle()
@Controller('webhooks/leads')
export class LeadWebhooksController {
  constructor(private readonly webhooks: LeadWebhooksService) {}

  @Post('website')
  @HttpCode(200)
  @ApiOperation({ summary: 'Website contact form -> lead (fields: name, email, phone, company, service_interest, budget_inr, message, utm_*)' })
  @ApiHeader({ name: 'X-Webhook-Secret', required: true })
  @ApiQuery({ name: 'org', required: false })
  website(@Body() body: unknown, @Headers('x-webhook-secret') secret: string | undefined, @Req() req: Request, @Query('org') org?: string): Promise<LeadWebhookOutcome> {
    return this.webhooks.website(body, secret, req.headers, org);
  }

  @Get('meta')
  @ApiOperation({ summary: 'Meta subscription handshake (hub.verify_token vs META_LEADS_VERIFY_TOKEN)' })
  verifyMeta(@Query('hub.mode') mode?: string, @Query('hub.verify_token') token?: string, @Query('hub.challenge') challenge?: string): string {
    return this.webhooks.verifyMeta(mode, token, challenge);
  }

  @Post('meta')
  @HttpCode(200)
  @ApiOperation({ summary: 'Meta Lead Ads `leadgen` changes (signature verified; details fetched via Graph API)' })
  @ApiHeader({ name: 'X-Hub-Signature-256', required: true })
  meta(@Req() req: RawBodyRequest<Request>, @Headers('x-hub-signature-256') signature: string | undefined, @Body() body: unknown, @Query('org') org?: string): Promise<LeadWebhookOutcome> {
    return this.webhooks.meta(req.rawBody, signature, body, req.headers, org);
  }

  @Post('google')
  @HttpCode(200)
  @ApiOperation({ summary: 'Google Ads Lead Form Extension webhook (google_key verified)' })
  google(@Body() body: unknown, @Req() req: Request, @Query('org') org?: string): Promise<LeadWebhookOutcome> {
    return this.webhooks.google(body, req.headers, org);
  }
}
