import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateTeamDto, ListTeamsQueryDto, TeamResponseDto, UpdateTeamDto } from './dto/team.dto';
import { TeamsService } from './teams.service';

@ApiTags('teams')
@ApiBearerAuth()
@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @RequirePermissions('users:read')
  list(@CurrentUser() user: RequestUser, @Query() query: ListTeamsQueryDto): Promise<PaginatedResponse<TeamResponseDto>> {
    return this.teams.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  @ApiOkResponse({ type: TeamResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TeamResponseDto> {
    return this.teams.get(user, id);
  }

  @Post()
  @RequirePermissions('users:write')
  @ApiOkResponse({ type: TeamResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateTeamDto): Promise<TeamResponseDto> {
    return this.teams.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('users:write')
  @ApiOkResponse({ type: TeamResponseDto })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTeamDto,
  ): Promise<TeamResponseDto> {
    return this.teams.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('users:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.teams.remove(user, id);
  }
}
