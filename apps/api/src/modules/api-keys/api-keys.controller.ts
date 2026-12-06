import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import { ListQueryDto } from '../../common/pagination/list-query.dto';
import type { RequestUser } from '../../common/types/request-user';
import { ApiKeysService } from './api-keys.service';
import { ApiKeyResponseDto, CreateApiKeyDto, CreatedApiKeyResponseDto } from './dto/api-key.dto';

@ApiTags('api-keys')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'API key not found' })
@UseGuards(StaffOnlyGuard)
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysService) {}

  @Get()
  @RequirePermissions('settings:manage')
  @ApiOperation({ summary: 'List issued API keys (key hashes are never returned; use keyPrefix to identify one)' })
  @ApiPaginatedResponse(ApiKeyResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListQueryDto): Promise<PaginatedResponse<ApiKeyResponseDto>> {
    return this.keys.list(user, query);
  }

  @Post()
  @RequirePermissions('settings:manage')
  @ApiOperation({ summary: 'Generate an API key. The full key is returned ONCE in this response and never again.' })
  @ApiCreatedResponse({ type: CreatedApiKeyResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateApiKeyDto): Promise<CreatedApiKeyResponseDto> {
    return this.keys.create(user, dto);
  }

  @Delete(':id')
  @RequirePermissions('settings:manage')
  @ApiOperation({ summary: 'Revoke an API key immediately' })
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  revoke(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.keys.revoke(user, id);
  }
}
