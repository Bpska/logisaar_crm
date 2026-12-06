import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { MessageResponseDto } from '../comms/dto/conversation.dto';
import { SendEmailDto } from './dto/send-email.dto';
import { EmailService } from './email.service';

@ApiTags('comms')
@ApiBearerAuth()
@Controller('comms/email')
export class EmailController {
  constructor(private readonly email: EmailService) {}

  @Post('send')
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Send an email (queued; the message status moves queued -> sent/failed)' })
  @ApiCreatedResponse({ type: MessageResponseDto })
  send(@CurrentUser() user: RequestUser, @Body() dto: SendEmailDto): Promise<MessageResponseDto> {
    return this.email.send(user, dto);
  }

  @Get('status')
  @RequirePermissions('comms:read')
  @ApiOperation({ summary: 'Whether outbound email is configured, and with which provider (for the settings page)' })
  status(): { provider: string; configured: boolean; fromAddress: string } {
    return this.email.status();
  }
}
