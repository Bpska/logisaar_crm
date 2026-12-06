import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { AutomationsService } from './automations.service';
import {
  ActionTypeCatalogueEntryDto,
  AutomationResponseDto,
  AutomationRunResponseDto,
  CreateAutomationDto,
  ListAutomationRunsQueryDto,
  ListAutomationsQueryDto,
  TriggerCatalogueEntryDto,
  UpdateAutomationDto,
} from './dto/automation.dto';

@ApiTags('automations')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Automation not found' })
@Controller('automations')
export class AutomationsController {
  constructor(private readonly automations: AutomationsService) {}

  @Get()
  @RequirePermissions('automations:read')
  @ApiPaginatedResponse(AutomationResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListAutomationsQueryDto): Promise<PaginatedResponse<AutomationResponseDto>> {
    return this.automations.list(user, query);
  }

  @Get('triggers')
  @RequirePermissions('automations:read')
  @ApiOperation({ summary: 'Catalogue of trigger types and their condition-field schema, for the automation builder' })
  @ApiOkResponse({ type: [TriggerCatalogueEntryDto] })
  listTriggers(): TriggerCatalogueEntryDto[] {
    return this.automations.listTriggers() as unknown as TriggerCatalogueEntryDto[];
  }

  @Get('action-types')
  @RequirePermissions('automations:read')
  @ApiOperation({ summary: 'Catalogue of action types and the params each needs, for the automation builder' })
  @ApiOkResponse({ type: [ActionTypeCatalogueEntryDto] })
  listActionTypes(): ActionTypeCatalogueEntryDto[] {
    return this.automations.listActionTypes() as unknown as ActionTypeCatalogueEntryDto[];
  }

  @Get(':id')
  @RequirePermissions('automations:read')
  @ApiOkResponse({ type: AutomationResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<AutomationResponseDto> {
    return this.automations.get(user, id);
  }

  @Get(':id/runs')
  @RequirePermissions('automations:read')
  @ApiOperation({ summary: 'Execution history (status, error, per-action result) of one automation' })
  @ApiPaginatedResponse(AutomationRunResponseDto)
  runs(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListAutomationRunsQueryDto): Promise<PaginatedResponse<AutomationRunResponseDto>> {
    return this.automations.listRuns(user, id, query);
  }

  @Post()
  @RequirePermissions('automations:write')
  @ApiCreatedResponse({ type: AutomationResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid conditions or actions' })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateAutomationDto): Promise<AutomationResponseDto> {
    return this.automations.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('automations:write')
  @ApiOkResponse({ type: AutomationResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAutomationDto): Promise<AutomationResponseDto> {
    return this.automations.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('automations:delete')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.automations.remove(user, id);
  }
}
