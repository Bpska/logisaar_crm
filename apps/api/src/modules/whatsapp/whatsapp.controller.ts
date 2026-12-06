import { Body, Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { MessageResponseDto } from '../comms/dto/conversation.dto';
import { SendWhatsappDto } from './dto/whatsapp-template.dto';
import { WhatsappCredentialsService } from './whatsapp-credentials.service';
import { WhatsappService } from './whatsapp.service';

@ApiTags('comms')
@ApiBearerAuth()
@Controller('comms/whatsapp')
export class WhatsappController {
  constructor(
    private readonly whatsapp: WhatsappService,
    private readonly credentials: WhatsappCredentialsService,
  ) {}

  @Get('status')
  @RequirePermissions('comms:read')
  @ApiOperation({ summary: 'Whether outbound WhatsApp is configured (connected integration or env vars), for the settings page' })
  @ApiOkResponse({ schema: { properties: { configured: { type: 'boolean' }, source: { type: 'string', nullable: true }, phoneNumberId: { type: 'string', nullable: true } } } })
  async status(@CurrentUser() user: RequestUser): Promise<{ configured: boolean; source: 'integration' | 'env' | null; phoneNumberId: string | null }> {
    const creds = await this.credentials.resolve(user.organizationId);
    if (!creds) return { configured: false, source: null, phoneNumberId: null };
    return { configured: true, source: creds.integrationId ? 'integration' : 'env', phoneNumberId: creds.phoneNumberId ?? null };
  }

  @Post('send')
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Send a WhatsApp template or text message via the Meta Cloud API (queued). Also used as the settings-page test-send.' })
  @ApiCreatedResponse({ type: MessageResponseDto })
  send(@CurrentUser() user: RequestUser, @Body() dto: SendWhatsappDto): Promise<MessageResponseDto> {
    return this.whatsapp.send(user, dto);
  }
}
