import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  AddProjectMemberDto,
  CalendarResponseDto,
  CreateMilestoneDto,
  CreateProjectDto,
  CreateProjectFromTemplateDto,
  FromTemplateResponseDto,
  GanttResponseDto,
  ListCalendarQueryDto,
  ListMilestonesQueryDto,
  ListProjectsQueryDto,
  MilestoneResponseDto,
  ProjectMemberResponseDto,
  ProjectResponseDto,
  SendWeeklyUpdateDto,
  UpdateMilestoneDto,
  UpdateProjectDto,
  WeeklyUpdateDraftResponseDto,
} from './dto/project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Project (or child resource) not found' })
@UseGuards(StaffOnlyGuard)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'List projects (filter by client, service, status, manager, member, due range, overdue)' })
  @ApiPaginatedResponse(ProjectResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListProjectsQueryDto): Promise<PaginatedResponse<ProjectResponseDto>> {
    return this.projects.list(user, query);
  }

  @Post()
  @RequirePermissions('projects:write')
  @ApiCreatedResponse({ type: ProjectResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateProjectDto): Promise<ProjectResponseDto> {
    return this.projects.create(user, dto);
  }

  @Post('from-template')
  @RequirePermissions('projects:write')
  @ApiOperation({ summary: 'Create a project with milestones and tasks generated from a project template' })
  @ApiCreatedResponse({ type: FromTemplateResponseDto })
  createFromTemplate(@CurrentUser() user: RequestUser, @Body() dto: CreateProjectFromTemplateDto): Promise<FromTemplateResponseDto> {
    return this.projects.createFromTemplate(user, dto);
  }

  @Get(':id')
  @RequirePermissions('projects:read')
  @ApiOkResponse({ type: ProjectResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectResponseDto> {
    return this.projects.get(user, id);
  }

  @Patch(':id')
  @RequirePermissions('projects:write')
  @ApiOkResponse({ type: ProjectResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProjectDto): Promise<ProjectResponseDto> {
    return this.projects.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('projects:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.projects.remove(user, id);
  }

  @Post(':id/recalculate-progress')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('projects:write')
  @ApiOperation({ summary: 'Recompute progress_percent from tasks (70%) and milestones (30%)' })
  @ApiOkResponse({ type: ProjectResponseDto })
  recalculate(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectResponseDto> {
    return this.projects.recalculateProgress(user, id);
  }

  @Post(':id/recalculate-risk')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('projects:write')
  @ApiOperation({ summary: 'Recompute riskLevel from days-until-due vs. progress-vs-plan' })
  @ApiOkResponse({ type: ProjectResponseDto })
  recalculateRisk(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectResponseDto> {
    return this.projects.recalculateRisk(user, id);
  }

  // ----- Views (Gantt / calendar) --------------------------------------------

  @Get(':id/gantt')
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'Tasks + milestones shaped for a Gantt chart (start/due/dependencies)' })
  @ApiOkResponse({ type: GanttResponseDto })
  gantt(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<GanttResponseDto> {
    return this.projects.gantt(user, id);
  }

  @Get(':id/calendar')
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'Tasks + milestones due within one month (defaults to the current month)' })
  @ApiOkResponse({ type: CalendarResponseDto })
  calendar(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListCalendarQueryDto): Promise<CalendarResponseDto> {
    return this.projects.calendar(user, id, query);
  }

  // ----- Weekly update (AI-drafted, human approved) ---------------------------

  @Get(':id/weekly-update')
  @RequirePermissions('projects:read')
  @ApiOperation({ summary: 'List weekly update drafts (newest first)' })
  @ApiOkResponse({ type: WeeklyUpdateDraftResponseDto, isArray: true })
  listWeeklyUpdates(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<WeeklyUpdateDraftResponseDto[]> {
    return this.projects.listWeeklyUpdates(user, id);
  }

  @Post(':id/weekly-update/draft')
  @RequirePermissions('projects:write')
  @ApiOperation({ summary: 'AI-draft a weekly status update from progress %, milestones and risk (stub provider; requires approval before send)' })
  @ApiCreatedResponse({ type: WeeklyUpdateDraftResponseDto })
  draftWeeklyUpdate(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<WeeklyUpdateDraftResponseDto> {
    return this.projects.draftWeeklyUpdate(user, id);
  }

  @Post(':id/weekly-update/:draftId/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('projects:write')
  @ApiOkResponse({ type: WeeklyUpdateDraftResponseDto })
  approveWeeklyUpdate(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('draftId', ParseUUIDPipe) draftId: string,
  ): Promise<WeeklyUpdateDraftResponseDto> {
    return this.projects.approveWeeklyUpdate(user, id, draftId);
  }

  @Post(':id/weekly-update/:draftId/send')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('projects:write')
  @ApiOperation({ summary: 'Send an approved draft by email, WhatsApp or both ("Send progress update" button)' })
  @ApiOkResponse({ type: WeeklyUpdateDraftResponseDto })
  sendWeeklyUpdate(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('draftId', ParseUUIDPipe) draftId: string,
    @Body() dto: SendWeeklyUpdateDto,
  ): Promise<WeeklyUpdateDraftResponseDto> {
    return this.projects.sendWeeklyUpdate(user, id, draftId, dto);
  }

  // ----- Milestones --------------------------------------------------------

  @Get(':id/milestones')
  @RequirePermissions('projects:read')
  @ApiPaginatedResponse(MilestoneResponseDto)
  listMilestones(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListMilestonesQueryDto,
  ): Promise<PaginatedResponse<MilestoneResponseDto>> {
    return this.projects.listMilestones(user, id, query);
  }

  @Post(':id/milestones')
  @RequirePermissions('projects:write')
  @ApiCreatedResponse({ type: MilestoneResponseDto })
  createMilestone(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateMilestoneDto): Promise<MilestoneResponseDto> {
    return this.projects.createMilestone(user, id, dto);
  }

  @Patch(':id/milestones/:milestoneId')
  @RequirePermissions('projects:write')
  @ApiOkResponse({ type: MilestoneResponseDto })
  updateMilestone(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('milestoneId', ParseUUIDPipe) milestoneId: string,
    @Body() dto: UpdateMilestoneDto,
  ): Promise<MilestoneResponseDto> {
    return this.projects.updateMilestone(user, id, milestoneId, dto);
  }

  @Delete(':id/milestones/:milestoneId')
  @RequirePermissions('projects:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  removeMilestone(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Param('milestoneId', ParseUUIDPipe) milestoneId: string): Promise<void> {
    return this.projects.removeMilestone(user, id, milestoneId);
  }

  // ----- Members -----------------------------------------------------------

  @Get(':id/members')
  @RequirePermissions('projects:read')
  @ApiOkResponse({ type: ProjectMemberResponseDto, isArray: true })
  listMembers(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<ProjectMemberResponseDto[]> {
    return this.projects.listMembers(user, id);
  }

  @Post(':id/members')
  @RequirePermissions('projects:write')
  @ApiCreatedResponse({ type: ProjectMemberResponseDto })
  addMember(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddProjectMemberDto): Promise<ProjectMemberResponseDto> {
    return this.projects.addMember(user, id, dto);
  }

  @Delete(':id/members/:userId')
  @RequirePermissions('projects:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  removeMember(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string): Promise<void> {
    return this.projects.removeMember(user, id, userId);
  }
}
