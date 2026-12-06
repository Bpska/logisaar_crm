import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  ClientServiceResponseDto,
  CreateClientServiceDto,
  CreateRetainerPeriodDto,
  CreateServiceDto,
  ListClientServicesQueryDto,
  ListServicesQueryDto,
  RetainerPeriodResponseDto,
  RetainerUsageResponseDto,
  ServiceResponseDto,
  UpdateClientServiceDto,
  UpdateServiceDto,
} from './dto/service.dto';
import { ServicesService } from './services.service';

/** Service catalogue. There is no `services:*` permission: reads need `projects:read`, edits `settings:write`/`settings:delete`. */
@ApiTags('services')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Service not found' })
@UseGuards(StaffOnlyGuard)
@Controller('services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'List the service catalogue' })
  @ApiPaginatedResponse(ServiceResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListServicesQueryDto): Promise<PaginatedResponse<ServiceResponseDto>> {
    return this.services.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('projects:read')
  @ApiOkResponse({ type: ServiceResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ServiceResponseDto> {
    return this.services.get(user, id);
  }

  @Post()
  @RequirePermissions('settings:write')
  @ApiCreatedResponse({ type: ServiceResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateServiceDto): Promise<ServiceResponseDto> {
    return this.services.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('settings:write')
  @ApiOkResponse({ type: ServiceResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateServiceDto): Promise<ServiceResponseDto> {
    return this.services.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('settings:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.services.remove(user, id);
  }
}

@ApiTags('client-services')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Client service not found' })
@UseGuards(StaffOnlyGuard)
@Controller('client-services')
export class ClientServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @RequirePermissions('clients:read')
  @ApiOperation({ summary: 'List services bought by clients (retainer / one-time)' })
  @ApiPaginatedResponse(ClientServiceResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListClientServicesQueryDto): Promise<PaginatedResponse<ClientServiceResponseDto>> {
    return this.services.listClientServices(user, query);
  }

  @Get(':id')
  @RequirePermissions('clients:read')
  @ApiOkResponse({ type: ClientServiceResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ClientServiceResponseDto> {
    return this.services.getClientService(user, id);
  }

  @Post()
  @RequirePermissions('clients:write')
  @ApiCreatedResponse({ type: ClientServiceResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateClientServiceDto): Promise<ClientServiceResponseDto> {
    return this.services.createClientService(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('clients:write')
  @ApiOkResponse({ type: ClientServiceResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateClientServiceDto): Promise<ClientServiceResponseDto> {
    return this.services.updateClientService(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('clients:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.services.removeClientService(user, id);
  }

  @Get(':id/retainer')
  @RequirePermissions('clients:read')
  @ApiOperation({ summary: 'Hours used vs included for the retainer period containing today (else the most recent)' })
  @ApiOkResponse({ type: RetainerUsageResponseDto })
  getRetainer(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<RetainerUsageResponseDto> {
    return this.services.getRetainerUsage(user, id);
  }

  @Post(':id/retainer-periods')
  @RequirePermissions('clients:write')
  @ApiOperation({ summary: 'Define a retainer billing period and its included hours' })
  @ApiCreatedResponse({ type: RetainerPeriodResponseDto })
  createRetainerPeriod(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRetainerPeriodDto,
  ): Promise<RetainerPeriodResponseDto> {
    return this.services.createRetainerPeriod(user, id, dto);
  }
}
