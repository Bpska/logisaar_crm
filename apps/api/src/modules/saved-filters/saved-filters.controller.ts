import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateSavedFilterDto, ListSavedFiltersQueryDto, SavedFilterResponseDto } from './dto/saved-filter.dto';
import { SavedFiltersService } from './saved-filters.service';

/**
 * Per-user saved list filters (clients, leads, ...). Gated by the resource's own
 * `:read`/`:write` permission would require per-resource routing, so this shares
 * `notes:read`/`notes:write` the way tags and custom fields do — every seeded role
 * that can use lists already has it.
 */
@ApiTags('saved-filters')
@ApiBearerAuth()
@Controller('saved-filters')
export class SavedFiltersController {
  constructor(private readonly filters: SavedFiltersService) {}

  @Get()
  @RequirePermissions('notes:read')
  @ApiOperation({ summary: 'Your saved filters, optionally narrowed with ?resource=clients' })
  @ApiPaginatedResponse(SavedFilterResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListSavedFiltersQueryDto): Promise<PaginatedResponse<SavedFilterResponseDto>> {
    return this.filters.list(user, query);
  }

  @Post()
  @RequirePermissions('notes:write')
  @ApiCreatedResponse({ type: SavedFilterResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateSavedFilterDto): Promise<SavedFilterResponseDto> {
    return this.filters.create(user, dto);
  }

  @Delete(':id')
  @RequirePermissions('notes:write')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.filters.remove(user, id);
  }
}
