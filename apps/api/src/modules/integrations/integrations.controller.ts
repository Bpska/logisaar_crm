import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateIntegrationDto, IntegrationResponseDto, ListIntegrationsQueryDto, UpdateIntegrationDto } from './dto/integration.dto';
import { IntegrationsService } from './integrations.service';

@ApiTags('integrations')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Integration not found' })
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  @RequirePermissions('integrations:read')
  @ApiPaginatedResponse(IntegrationResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListIntegrationsQueryDto): Promise<PaginatedResponse<IntegrationResponseDto>> {
    return this.integrations.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('integrations:read')
  @ApiOkResponse({ type: IntegrationResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<IntegrationResponseDto> {
    return this.integrations.get(user, id);
  }

  @Post()
  @RequirePermissions('integrations:write')
  @ApiConflictResponse({ description: 'An integration with this provider and name exists' })
  @ApiCreatedResponse({ type: IntegrationResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateIntegrationDto): Promise<IntegrationResponseDto> {
    return this.integrations.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('integrations:write')
  @ApiOkResponse({ type: IntegrationResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIntegrationDto): Promise<IntegrationResponseDto> {
    return this.integrations.update(user, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('integrations:delete')
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.integrations.remove(user, id);
  }
}
