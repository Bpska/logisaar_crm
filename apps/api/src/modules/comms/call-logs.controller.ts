import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CallLogsService } from './call-logs.service';
import { CallLogResponseDto, CreateCallLogDto, ListCallLogsQueryDto, UpdateCallLogDto } from './dto/call-log.dto';

@ApiTags('call-logs')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Call log not found' })
@Controller('call-logs')
export class CallLogsController {
  constructor(private readonly callLogs: CallLogsService) {}

  @Get()
  @RequirePermissions('comms:read')
  @ApiPaginatedResponse(CallLogResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCallLogsQueryDto): Promise<PaginatedResponse<CallLogResponseDto>> {
    return this.callLogs.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('comms:read')
  @ApiOkResponse({ type: CallLogResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CallLogResponseDto> {
    return this.callLogs.get(user, id);
  }

  @Post()
  @RequirePermissions('comms:write')
  @ApiCreatedResponse({ type: CallLogResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateCallLogDto): Promise<CallLogResponseDto> {
    return this.callLogs.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('comms:write')
  @ApiOkResponse({ type: CallLogResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCallLogDto): Promise<CallLogResponseDto> {
    return this.callLogs.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('comms:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.callLogs.remove(user, id);
  }
}
