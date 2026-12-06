import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateTimeEntryDto,
  ListTimeEntriesQueryDto,
  StartTimerDto,
  TimeEntryResponseDto,
  TimeEntryTotalsResponseDto,
  UpdateTimeEntryDto,
} from './dto/time-entry.dto';
import { TimeEntriesService } from './time-entries.service';

@ApiTags('time-entries')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Time entry not found' })
@UseGuards(StaffOnlyGuard)
@Controller('time-entries')
export class TimeEntriesController {
  constructor(private readonly entries: TimeEntriesService) {}

  @Get()
  @RequirePermissions('time_entries:read')
  @ApiOperation({ summary: 'List time entries (filters: userId, projectId, taskId, from/to, billable, running, mine)' })
  @ApiPaginatedResponse(TimeEntryResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListTimeEntriesQueryDto): Promise<PaginatedResponse<TimeEntryResponseDto>> {
    return this.entries.list(user, query);
  }

  // Declared before `:id` so "totals" is not parsed as an id.
  @Get('totals')
  @RequirePermissions('time_entries:read')
  @ApiOperation({ summary: 'Minutes, billable minutes / amount, by user and by project for the same filters as the list' })
  @ApiOkResponse({ type: TimeEntryTotalsResponseDto })
  totals(@CurrentUser() user: RequestUser, @Query() query: ListTimeEntriesQueryDto): Promise<TimeEntryTotalsResponseDto> {
    return this.entries.totals(user, query);
  }

  @Get(':id')
  @RequirePermissions('time_entries:read')
  @ApiOkResponse({ type: TimeEntryResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TimeEntryResponseDto> {
    return this.entries.get(user, id);
  }

  @Post()
  @RequirePermissions('time_entries:write')
  @ApiOperation({ summary: 'Log time (startedAt + endedAt or minutes), or start a timer by omitting both' })
  @ApiCreatedResponse({ type: TimeEntryResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateTimeEntryDto): Promise<TimeEntryResponseDto> {
    return this.entries.create(user, dto);
  }

  @Post('start')
  @RequirePermissions('time_entries:write')
  @ApiOperation({ summary: 'Start a running timer now (409 when one is already running)' })
  @ApiCreatedResponse({ type: TimeEntryResponseDto })
  start(@CurrentUser() user: RequestUser, @Body() dto: StartTimerDto): Promise<TimeEntryResponseDto> {
    return this.entries.startTimer(user, dto);
  }

  @Post(':id/stop')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('time_entries:write')
  @ApiOkResponse({ type: TimeEntryResponseDto })
  stop(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TimeEntryResponseDto> {
    return this.entries.stopTimer(user, id);
  }

  @Patch(':id')
  @RequirePermissions('time_entries:write')
  @ApiOkResponse({ type: TimeEntryResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTimeEntryDto): Promise<TimeEntryResponseDto> {
    return this.entries.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('time_entries:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.entries.remove(user, id);
  }
}
