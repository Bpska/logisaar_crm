import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { CreateProjectTemplateDto, ListProjectTemplatesQueryDto, ProjectTemplateResponseDto, UpdateProjectTemplateDto } from './dto/project-template.dto';
import { ProjectTemplatesService } from './templates.service';

/** Project templates reuse the `projects:*` permissions. */
@ApiTags('project-templates')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Project template not found' })
@UseGuards(StaffOnlyGuard)
@Controller('project-templates')
export class ProjectTemplatesController {
  constructor(private readonly templates: ProjectTemplatesService) {}

  @Get()
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'List project templates (with their template tasks)' })
  @ApiPaginatedResponse(ProjectTemplateResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListProjectTemplatesQueryDto): Promise<PaginatedResponse<ProjectTemplateResponseDto>> {
    return this.templates.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('projects:read')
  @ApiOkResponse({ type: ProjectTemplateResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectTemplateResponseDto> {
    return this.templates.get(user, id);
  }

  @Post()
  @RequirePermissions('projects:write')
  @ApiCreatedResponse({ type: ProjectTemplateResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateProjectTemplateDto): Promise<ProjectTemplateResponseDto> {
    return this.templates.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('projects:write')
  @ApiOperation({ summary: 'Update a template. `tasks`, when sent, replaces all template tasks.' })
  @ApiOkResponse({ type: ProjectTemplateResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProjectTemplateDto): Promise<ProjectTemplateResponseDto> {
    return this.templates.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('projects:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.templates.remove(user, id);
  }
}
