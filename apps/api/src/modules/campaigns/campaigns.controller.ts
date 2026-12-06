import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CampaignsService } from './campaigns.service';
import {
  BuildRecipientsResultDto,
  CampaignRecipientResponseDto,
  CampaignResponseDto,
  CreateCampaignDto,
  ListCampaignRecipientsQueryDto,
  ListCampaignsQueryDto,
  ScheduleCampaignDto,
  UpdateCampaignDto,
} from './dto/campaign.dto';

@ApiTags('campaigns')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Campaign not found' })
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @RequirePermissions('campaigns:read')
  @ApiPaginatedResponse(CampaignResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCampaignsQueryDto): Promise<PaginatedResponse<CampaignResponseDto>> {
    return this.campaigns.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('campaigns:read')
  @ApiOkResponse({ type: CampaignResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CampaignResponseDto> {
    return this.campaigns.get(user, id);
  }

  @Post()
  @RequirePermissions('campaigns:write')
  @ApiCreatedResponse({ type: CampaignResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateCampaignDto): Promise<CampaignResponseDto> {
    return this.campaigns.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('campaigns:write')
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiConflictResponse({ description: 'Only draft, scheduled or paused campaigns can be edited' })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCampaignDto): Promise<CampaignResponseDto> {
    return this.campaigns.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('campaigns:delete')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.campaigns.remove(user, id);
  }

  @Get(':id/recipients')
  @RequirePermissions('campaigns:read')
  @ApiPaginatedResponse(CampaignRecipientResponseDto)
  recipients(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListCampaignRecipientsQueryDto): Promise<PaginatedResponse<CampaignRecipientResponseDto>> {
    return this.campaigns.listRecipients(user, id, query);
  }

  @Post(':id/recipients/build')
  @HttpCode(200)
  @RequirePermissions('campaigns:write')
  @ApiOperation({ summary: 'Resolve the audience filter (leads / contacts / clients) into recipients' })
  @ApiOkResponse({ type: BuildRecipientsResultDto })
  buildRecipients(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<BuildRecipientsResultDto> {
    return this.campaigns.buildRecipients(user, id);
  }

  @Post(':id/schedule')
  @HttpCode(200)
  @RequirePermissions('campaigns:write')
  @ApiOperation({ summary: 'Schedule the campaign to start at a future time' })
  @ApiOkResponse({ type: CampaignResponseDto })
  schedule(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ScheduleCampaignDto): Promise<CampaignResponseDto> {
    return this.campaigns.schedule(user, id, dto);
  }

  @Post(':id/send')
  @HttpCode(200)
  @RequirePermissions('campaigns:write')
  @ApiOperation({ summary: 'Send now: enqueue one email / WhatsApp message per pending recipient' })
  @ApiOkResponse({ type: CampaignResponseDto })
  @ApiBadRequestResponse({ description: 'Missing / unapproved template or empty audience' })
  send(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CampaignResponseDto> {
    return this.campaigns.send(user, id);
  }

  @Post(':id/pause')
  @HttpCode(200)
  @RequirePermissions('campaigns:write')
  @ApiOkResponse({ type: CampaignResponseDto })
  pause(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CampaignResponseDto> {
    return this.campaigns.pause(user, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('campaigns:write')
  @ApiOkResponse({ type: CampaignResponseDto })
  cancel(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CampaignResponseDto> {
    return this.campaigns.cancel(user, id);
  }
}
