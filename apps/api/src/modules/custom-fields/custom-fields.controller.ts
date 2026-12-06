import { Body, Controller, Delete, Get, HttpCode, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { EntityType } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CustomFieldsService } from './custom-fields.service';
import {
  CreateCustomFieldDto,
  CustomFieldResponseDto,
  CustomFieldValuesResponseDto,
  ListCustomFieldsQueryDto,
  SetCustomFieldValuesDto,
  UpdateCustomFieldDto,
} from './dto/custom-field.dto';

/**
 * Definitions are administered with `settings:*`; reading definitions and reading/writing values uses
 * `notes:*` (the seeded permission every staff role holds for annotating records).
 */
@ApiTags('custom-fields')
@ApiBearerAuth()
@Controller('custom-fields')
export class CustomFieldsController {
  constructor(private readonly fields: CustomFieldsService) {}

  @Get()
  @RequirePermissions('notes:read')
  @ApiPaginatedResponse(CustomFieldResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListCustomFieldsQueryDto): Promise<PaginatedResponse<CustomFieldResponseDto>> {
    return this.fields.list(user, query);
  }

  // Value routes are declared before `:id` routes.
  @Get('values/:entityType/:entityId')
  @RequirePermissions('notes:read')
  @ApiOperation({ summary: 'Custom field values of one record (all defined fields, null when unset)' })
  @ApiParam({ name: 'entityType', enum: EntityType })
  @ApiOkResponse({ type: CustomFieldValuesResponseDto })
  getValues(
    @CurrentUser() user: RequestUser,
    @Param('entityType', new ParseEnumPipe(EntityType)) entityType: EntityType,
    @Param('entityId', ParseUUIDPipe) entityId: string,
  ): Promise<CustomFieldValuesResponseDto> {
    return this.fields.getValues(user, entityType, entityId);
  }

  @Put('values/:entityType/:entityId')
  @RequirePermissions('notes:write')
  @ApiOperation({ summary: 'Set custom field values (merge; null clears). Values are validated against the field type.' })
  @ApiParam({ name: 'entityType', enum: EntityType })
  @ApiOkResponse({ type: CustomFieldValuesResponseDto })
  setValues(
    @CurrentUser() user: RequestUser,
    @Param('entityType', new ParseEnumPipe(EntityType)) entityType: EntityType,
    @Param('entityId', ParseUUIDPipe) entityId: string,
    @Body() dto: SetCustomFieldValuesDto,
  ): Promise<CustomFieldValuesResponseDto> {
    return this.fields.setValues(user, entityType, entityId, dto);
  }

  @Get(':id')
  @RequirePermissions('notes:read')
  @ApiNotFoundResponse({ description: 'Custom field not found' })
  @ApiOkResponse({ type: CustomFieldResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<CustomFieldResponseDto> {
    return this.fields.get(user, id);
  }

  @Post()
  @RequirePermissions('settings:write')
  @ApiCreatedResponse({ type: CustomFieldResponseDto })
  @ApiConflictResponse({ description: 'Key already used for this entity type' })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateCustomFieldDto): Promise<CustomFieldResponseDto> {
    return this.fields.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('settings:write')
  @ApiOkResponse({ type: CustomFieldResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomFieldDto): Promise<CustomFieldResponseDto> {
    return this.fields.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('settings:delete')
  @HttpCode(204)
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.fields.remove(user, id);
  }
}
