import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateScheduledReportDto,
  ListScheduledReportsQueryDto,
  ScheduledReportResponseDto,
  ScheduledReportRunResponseDto,
  UpdateScheduledReportDto,
} from './dto/scheduled-report.dto';
import { ScheduledReportsService } from './scheduled-reports.service';

/** Reports emailed (CSV / PDF attachment) to a recipient list daily, weekly or monthly. */
@ApiTags('reports')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Scheduled report not found' })
@UseGuards(StaffOnlyGuard)
@Controller('reports/scheduled')
export class ScheduledReportsController {
  constructor(private readonly scheduled: ScheduledReportsService) {}

  @Get()
  @RequirePermissions('reports:read')
  @ApiPaginatedResponse(ScheduledReportResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListScheduledReportsQueryDto): Promise<PaginatedResponse<ScheduledReportResponseDto>> {
    return this.scheduled.list(user, query);
  }

  @Post()
  @RequirePermissions('reports:write')
  @ApiOperation({ summary: 'Schedule a report; future runs execute with the creator\'s permissions' })
  @ApiCreatedResponse({ type: ScheduledReportResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateScheduledReportDto): Promise<ScheduledReportResponseDto> {
    return this.scheduled.create(user, dto);
  }

  @Get(':id')
  @RequirePermissions('reports:read')
  @ApiOkResponse({ type: ScheduledReportResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ScheduledReportResponseDto> {
    return this.scheduled.get(user, id);
  }

  @Patch(':id')
  @RequirePermissions('reports:write')
  @ApiOkResponse({ type: ScheduledReportResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateScheduledReportDto): Promise<ScheduledReportResponseDto> {
    return this.scheduled.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('reports:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.scheduled.remove(user, id);
  }

  @Post(':id/run')
  @HttpCode(200)
  @RequirePermissions('reports:write')
  @ApiOperation({ summary: 'Generate and email the report now (as the caller); the schedule is unchanged' })
  @ApiOkResponse({ type: ScheduledReportRunResponseDto })
  runNow(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ScheduledReportRunResponseDto> {
    return this.scheduled.runNow(user, id);
  }
}
