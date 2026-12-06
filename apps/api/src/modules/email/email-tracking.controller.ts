import { Controller, Get, Headers, Ip, Param, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiQuery, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { EmailTrackingService } from './email-tracking.service';
import { TRANSPARENT_PNG } from './lib/tracking';

/**
 * Open/click tracking. Public (embedded in outbound email) and exempt from throttling
 * (a single send can generate many opens from image-prefetching mail clients).
 */
@ApiTags('comms')
@Public()
@SkipThrottle()
@Controller('e')
export class EmailTrackingController {
  constructor(private readonly tracking: EmailTrackingService) {}

  @Get(':messageId/pixel.png')
  @ApiOperation({ summary: 'Email open-tracking pixel (1x1 transparent PNG, always returned even for an unknown id)' })
  @ApiProduces('image/png')
  async pixel(@Param('messageId') messageId: string, @Ip() ip: string, @Headers('user-agent') userAgent: string | undefined, @Res() res: Response): Promise<void> {
    await this.tracking.recordOpen(messageId, { ip, userAgent }).catch(() => undefined);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.end(TRANSPARENT_PNG);
  }

  @Get(':messageId/click')
  @ApiOperation({ summary: 'Email click-tracking redirect: records the click, then 302s to `url` (http/https only)' })
  @ApiQuery({ name: 'url', required: true })
  async click(@Param('messageId') messageId: string, @Query('url') url: string | undefined, @Ip() ip: string, @Headers('user-agent') userAgent: string | undefined, @Res() res: Response): Promise<void> {
    const target = await this.tracking.recordClick(messageId, url, { ip, userAgent });
    res.redirect(302, target ?? '/');
  }
}
