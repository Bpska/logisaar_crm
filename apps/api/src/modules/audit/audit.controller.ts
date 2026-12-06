import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AuditLogsService } from './audit.service';
import { AuditLogResponseDto, ListAuditLogsQueryDto } from './dto/audit.dto';

@ApiTags('audit')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly logs: AuditLogsService) {}

  @Get()
  @RequirePermissions('audit:read')
  @ApiOperation({ summary: 'List audit log entries (filters: actorId, entityType, entityId, action, from/to)' })
  @ApiPaginatedResponse(AuditLogResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListAuditLogsQueryDto): Promise<PaginatedResponse<AuditLogResponseDto>> {
    return this.logs.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('audit:read')
  @ApiOkResponse({ type: AuditLogResponseDto })
  @ApiNotFoundResponse({ description: 'Audit log entry not found' })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<AuditLogResponseDto> {
    return this.logs.get(user, id);
  }
}
