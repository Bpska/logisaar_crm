import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateServicePackageDto, ListServicePackagesQueryDto, ServicePackageResponseDto, UpdateServicePackageDto } from './dto/service-package.dto';
import { ServicePackagesService } from './service-packages.service';

/** Service packages are part of the proposal builder: they use `proposals:*`. */
@ApiTags('service-packages')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Service package not found' })
@UseGuards(StaffOnlyGuard)
@Controller('service-packages')
export class ServicePackagesController {
  constructor(private readonly packages: ServicePackagesService) {}

  @Get()
  @RequirePermissions('proposals:read')
  @ApiOperation({ summary: 'List the reusable service-package catalogue (filter by serviceId, isActive)' })
  @ApiPaginatedResponse(ServicePackageResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListServicePackagesQueryDto): Promise<PaginatedResponse<ServicePackageResponseDto>> {
    return this.packages.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('proposals:read')
  @ApiOkResponse({ type: ServicePackageResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ServicePackageResponseDto> {
    return this.packages.get(user, id);
  }

  @Post()
  @RequirePermissions('proposals:write')
  @ApiCreatedResponse({ type: ServicePackageResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateServicePackageDto): Promise<ServicePackageResponseDto> {
    return this.packages.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('proposals:write')
  @ApiOkResponse({ type: ServicePackageResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateServicePackageDto): Promise<ServicePackageResponseDto> {
    return this.packages.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('proposals:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.packages.remove(user, id);
  }
}
