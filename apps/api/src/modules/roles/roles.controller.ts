import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateRoleDto,
  ListRolesQueryDto,
  PermissionResponseDto,
  RolePermissionsResponseDto,
  RoleResponseDto,
  SetRolePermissionsDto,
  UpdateRoleDto,
} from './dto/role.dto';
import { RolesService } from './roles.service';

@ApiTags('roles')
@ApiBearerAuth()
@Controller()
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('permissions')
  @RequirePermissions('roles:read')
  @ApiOkResponse({ type: PermissionResponseDto, isArray: true })
  catalogue(): Promise<PermissionResponseDto[]> {
    return this.roles.permissionCatalogue();
  }

  @Get('roles')
  @RequirePermissions('roles:read')
  list(@CurrentUser() user: RequestUser, @Query() query: ListRolesQueryDto): Promise<PaginatedResponse<RoleResponseDto>> {
    return this.roles.list(user, query);
  }

  @Get('roles/:id')
  @RequirePermissions('roles:read')
  @ApiOkResponse({ type: RoleResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<RoleResponseDto> {
    return this.roles.get(user, id);
  }

  @Post('roles')
  @RequirePermissions('roles:write')
  @ApiOkResponse({ type: RoleResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateRoleDto): Promise<RoleResponseDto> {
    return this.roles.create(user, dto);
  }

  @Patch('roles/:id')
  @RequirePermissions('roles:write')
  @ApiOkResponse({ type: RoleResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ): Promise<RoleResponseDto> {
    return this.roles.update(user, id, dto);
  }

  @Get('roles/:id/permissions')
  @RequirePermissions('roles:read')
  @ApiOkResponse({ type: RolePermissionsResponseDto })
  getPermissions(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<RolePermissionsResponseDto> {
    return this.roles.getPermissions(user, id);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('roles:manage')
  @ApiOkResponse({ type: RoleResponseDto })
  setPermissions(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolePermissionsDto,
  ): Promise<RoleResponseDto> {
    return this.roles.setPermissions(user, id, dto);
  }

  @Delete('roles/:id')
  @RequirePermissions('roles:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.roles.remove(user, id);
  }
}
