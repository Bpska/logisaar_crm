import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto, UserResponseDto } from './dto/user.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users:read')
  list(@CurrentUser() user: RequestUser, @Query() query: ListUsersQueryDto): Promise<PaginatedResponse<UserResponseDto>> {
    return this.users.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOkResponse({ type: UserResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<UserResponseDto> {
    return this.users.get(user, id);
  }

  @Post()
  @RequirePermissions('users:write')
  @ApiOkResponse({ type: UserResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateUserDto): Promise<UserResponseDto> {
    return this.users.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('users:write')
  @ApiOkResponse({ type: UserResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ): Promise<UserResponseDto> {
    return this.users.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.users.remove(user, id);
  }
}
