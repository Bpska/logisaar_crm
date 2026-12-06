import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { UnsubscribeConfirmationDto } from './dto/unsubscribe.dto';
import { UnsubscribesService } from './unsubscribes.service';

/**
 * One-click unsubscribe (RFC 8058 `List-Unsubscribe-Post`): GET performs it directly so a mail
 * client or a person clicking the email footer link needs no further confirmation; POST is the
 * same action for clients that submit it as a zero-content form. The token is a self-contained,
 * HMAC-signed (org, email) pair — no database lookup is needed to know who is unsubscribing.
 */
@ApiTags('comms')
@Public()
@SkipThrottle()
@Controller('public/unsubscribe')
export class PublicUnsubscribeController {
  constructor(private readonly unsubscribes: UnsubscribesService) {}

  @Get(':token')
  @ApiOperation({ summary: 'One-click unsubscribe' })
  @ApiOkResponse({ type: UnsubscribeConfirmationDto })
  get(@Param('token') token: string): Promise<UnsubscribeConfirmationDto> {
    return this.unsubscribes.confirm(token);
  }

  @Post(':token')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm unsubscribe (same effect as the GET; for List-Unsubscribe-Post)' })
  @ApiOkResponse({ type: UnsubscribeConfirmationDto })
  post(@Param('token') token: string): Promise<UnsubscribeConfirmationDto> {
    return this.unsubscribes.confirm(token);
  }
}
