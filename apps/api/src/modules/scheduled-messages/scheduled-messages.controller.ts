import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateScheduledMessageDto, ListScheduledMessagesQueryDto, ScheduledMessageResponseDto, UpdateScheduledMessageDto } from './dto/scheduled-message.dto';
import { ScheduledMessagesService } from './scheduled-messages.service';

@ApiTags('scheduled-messages')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Scheduled message not found' })
@Controller('scheduled-messages')
export class ScheduledMessagesController {
  constructor(private readonly scheduled: ScheduledMessagesService) {}

  @Get()
  @RequirePermissions('comms:read')
  @ApiPaginatedResponse(ScheduledMessageResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListScheduledMessagesQueryDto): Promise<PaginatedResponse<ScheduledMessageResponseDto>> {
    return this.scheduled.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('comms:read')
  @ApiOkResponse({ type: ScheduledMessageResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ScheduledMessageResponseDto> {
    return this.scheduled.get(user, id);
  }

  @Post()
  @RequirePermissions('comms:write')
  @ApiOperation({ summary: 'Schedule an email or WhatsApp message for later' })
  @ApiCreatedResponse({ type: ScheduledMessageResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateScheduledMessageDto): Promise<ScheduledMessageResponseDto> {
    return this.scheduled.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: ScheduledMessageResponseDto })
  @ApiConflictResponse({ description: 'Only pending messages can be edited' })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateScheduledMessageDto): Promise<ScheduledMessageResponseDto> {
    return this.scheduled.update(user, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: ScheduledMessageResponseDto })
  @ApiConflictResponse({ description: 'Only pending messages can be cancelled' })
  cancel(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ScheduledMessageResponseDto> {
    return this.scheduled.cancel(user, id);
  }

  @Delete(':id')
  @RequirePermissions('comms:delete')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.scheduled.remove(user, id);
  }
}
