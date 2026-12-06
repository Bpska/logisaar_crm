import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  AssignLeadDto,
  ConvertLeadDto,
  CreateLeadActivityDto,
  CreateLeadDto,
  UpdateLeadDto,
  UpdateLeadStatusDto,
} from './dto/lead-input.dto';
import { LeadActivityResponseDto, LeadConversionResponseDto, LeadResponseDto } from './dto/lead-response.dto';
import { ListLeadActivitiesQueryDto, ListLeadsQueryDto } from './dto/list-leads-query.dto';
import { LeadsService } from './leads.service';

/**
 * REFERENCE CONTROLLER: thin. Parse/validate (DTOs + ParseUUIDPipe), check
 * permissions (decorator), delegate to the service with the CurrentUser.
 */
@ApiTags('leads')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Lead not found (or belongs to another organization)' })
@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  @RequirePermissions('leads:read')
  @ApiOperation({ summary: 'List leads (search, filter, sort, paginate)' })
  @ApiPaginatedResponse(LeadResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListLeadsQueryDto): Promise<PaginatedResponse<LeadResponseDto>> {
    return this.leads.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('leads:read')
  @ApiOkResponse({ type: LeadResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<LeadResponseDto> {
    return this.leads.get(user, id);
  }

  @Post()
  @RequirePermissions('leads:write')
  @ApiCreatedResponse({ type: LeadResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateLeadDto): Promise<LeadResponseDto> {
    return this.leads.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('leads:write')
  @ApiOkResponse({ type: LeadResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadDto,
  ): Promise<LeadResponseDto> {
    return this.leads.update(user, id, dto);
  }

  @Patch(':id/status')
  @RequirePermissions('leads:write')
  @ApiOkResponse({ type: LeadResponseDto })
  changeStatus(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLeadStatusDto,
  ): Promise<LeadResponseDto> {
    return this.leads.changeStatus(user, id, dto);
  }

  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:write')
  @ApiOkResponse({ type: LeadResponseDto })
  assign(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignLeadDto,
  ): Promise<LeadResponseDto> {
    return this.leads.assign(user, id, dto);
  }

  @Get(':id/activities')
  @RequirePermissions('leads:read')
  @ApiPaginatedResponse(LeadActivityResponseDto)
  listActivities(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListLeadActivitiesQueryDto,
  ): Promise<PaginatedResponse<LeadActivityResponseDto>> {
    return this.leads.listActivities(user, id, query);
  }

  @Post(':id/activities')
  @RequirePermissions('leads:write')
  @ApiCreatedResponse({ type: LeadActivityResponseDto })
  addActivity(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateLeadActivityDto,
  ): Promise<LeadActivityResponseDto> {
    return this.leads.addActivity(user, id, dto);
  }

  @Post(':id/convert')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('leads:write', 'clients:write')
  @ApiOperation({ summary: 'Convert to company + client + contact (+ optional deal) in one transaction' })
  @ApiOkResponse({ type: LeadConversionResponseDto })
  @ApiConflictResponse({ description: 'Lead already converted' })
  convert(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertLeadDto,
  ): Promise<LeadConversionResponseDto> {
    return this.leads.convert(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('leads:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.leads.remove(user, id);
  }
}
