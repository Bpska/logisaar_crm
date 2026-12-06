import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { ActivityLogEntryDto, PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsService } from './clients.service';
import {
  ActivityLogEntryResponseDto,
  ClientBulkActionDto,
  ClientBulkActionResponseDto,
  ClientHealthResponseDto,
  ClientMergeResponseDto,
  ClientOverviewResponseDto,
  ClientResponseDto,
  CreateClientDto,
  ListActivityQueryDto,
  ListClientsQueryDto,
  MergeClientDto,
  UpdateClientDto,
} from './dto/client.dto';

@ApiTags('clients')
@ApiBearerAuth()
@Controller('clients')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  @RequirePermissions('clients:read')
  list(@CurrentUser() user: RequestUser, @Query() query: ListClientsQueryDto): Promise<PaginatedResponse<ClientResponseDto>> {
    return this.clients.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('clients:read')
  @ApiOkResponse({ type: ClientResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ClientResponseDto> {
    return this.clients.get(user, id);
  }

  @Get(':id/overview')
  @RequirePermissions('clients:read')
  @ApiOkResponse({ type: ClientOverviewResponseDto })
  overview(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ClientOverviewResponseDto> {
    return this.clients.overview(user, id);
  }

  @Get(':id/activity')
  @RequirePermissions('clients:read')
  @ApiOperation({ summary: "A client's activity timeline, newest first" })
  @ApiPaginatedResponse(ActivityLogEntryResponseDto)
  activity(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListActivityQueryDto,
  ): Promise<PaginatedResponse<ActivityLogEntryDto>> {
    return this.clients.activity(user, id, query);
  }

  @Post()
  @RequirePermissions('clients:write')
  @ApiCreatedResponse({ type: ClientResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateClientDto): Promise<ClientResponseDto> {
    return this.clients.create(user, dto);
  }

  @Post('bulk')
  @RequirePermissions('clients:write')
  @ApiOperation({ summary: 'Bulk assign / tag / archive clients; best-effort per id' })
  @ApiOkResponse({ type: ClientBulkActionResponseDto })
  bulk(@CurrentUser() user: RequestUser, @Body() dto: ClientBulkActionDto): Promise<ClientBulkActionResponseDto> {
    return this.clients.bulk(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('clients:write')
  @ApiOkResponse({ type: ClientResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClientDto,
  ): Promise<ClientResponseDto> {
    return this.clients.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('clients:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.clients.remove(user, id);
  }

  @Post(':id/merge')
  @RequirePermissions('clients:merge')
  @ApiOperation({ summary: "Merge a duplicate client's projects/invoices/contacts/conversations into this one, then soft-delete it" })
  @ApiOkResponse({ type: ClientMergeResponseDto })
  merge(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeClientDto,
  ): Promise<ClientMergeResponseDto> {
    return this.clients.merge(user, id, dto);
  }

  @Post(':id/recalculate-health')
  @RequirePermissions('clients:write')
  @ApiOperation({ summary: 'Recompute this client\'s health score on demand (also runs nightly for every client)' })
  @ApiOkResponse({ type: ClientHealthResponseDto })
  recalculateHealth(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ClientHealthResponseDto> {
    return this.clients.recalculateHealth(user, id);
  }
}
