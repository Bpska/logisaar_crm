import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import {
  CreateTaskCommentDto,
  CreateTaskDto,
  ListTaskCommentsQueryDto,
  ListTasksQueryDto,
  MoveTaskDto,
  ReplaceChecklistDto,
  TaskCommentResponseDto,
  TaskDependencyResponseDto,
  TaskResponseDto,
  UpdateChecklistItemDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { TasksService } from './tasks.service';

@ApiTags('tasks')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Task not found (or belongs to another organization)' })
@UseGuards(StaffOnlyGuard)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'List tasks (filters: status, priority, assigneeId, projectId, dueFrom/dueTo, labels, mine=true, overdue)' })
  @ApiPaginatedResponse(TaskResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListTasksQueryDto): Promise<PaginatedResponse<TaskResponseDto>> {
    return this.tasks.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('tasks:read')
  @ApiOkResponse({ type: TaskResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TaskResponseDto> {
    return this.tasks.get(user, id);
  }

  @Post()
  @RequirePermissions('tasks:write')
  @ApiCreatedResponse({ type: TaskResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateTaskDto): Promise<TaskResponseDto> {
    return this.tasks.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('tasks:write')
  @ApiOkResponse({ type: TaskResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto): Promise<TaskResponseDto> {
    return this.tasks.update(user, id, dto);
  }

  @Patch(':id/move')
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Kanban move: new status + float position (the column is re-spaced when gaps get tiny)' })
  @ApiOkResponse({ type: TaskResponseDto })
  move(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveTaskDto): Promise<TaskResponseDto> {
    return this.tasks.move(user, id, dto);
  }

  @Put(':id/checklist')
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Replace the whole checklist' })
  @ApiOkResponse({ type: TaskResponseDto })
  replaceChecklist(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceChecklistDto,
  ): Promise<TaskResponseDto> {
    return this.tasks.replaceChecklist(user, id, dto);
  }

  @Patch(':id/checklist/:itemId')
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Tick / rename one checklist item' })
  @ApiOkResponse({ type: TaskResponseDto })
  updateChecklistItem(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateChecklistItemDto,
  ): Promise<TaskResponseDto> {
    return this.tasks.updateChecklistItem(user, id, itemId, dto);
  }

  @Get(':id/comments')
  @RequirePermissions('tasks:read')
  @ApiPaginatedResponse(TaskCommentResponseDto)
  listComments(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListTaskCommentsQueryDto,
  ): Promise<PaginatedResponse<TaskCommentResponseDto>> {
    return this.tasks.listComments(user, id, query);
  }

  @Post(':id/comments')
  @RequirePermissions('tasks:write')
  @ApiCreatedResponse({ type: TaskCommentResponseDto })
  addComment(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTaskCommentDto,
  ): Promise<TaskCommentResponseDto> {
    return this.tasks.addComment(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('tasks:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'Soft-deleted' })
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.tasks.remove(user, id);
  }

  // ----- Dependencies --------------------------------------------------------

  @Get(':id/dependencies')
  @RequirePermissions('tasks:read')
  @ApiOperation({ summary: 'List the tasks this task depends on' })
  @ApiOkResponse({ type: TaskDependencyResponseDto, isArray: true })
  listDependencies(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<TaskDependencyResponseDto[]> {
    return this.tasks.listDependencies(user, id);
  }

  @Post(':id/dependencies/:dependsOnId')
  @RequirePermissions('tasks:write')
  @ApiOperation({ summary: 'Add a dependency (this task depends on dependsOnId); rejects self-deps and cycles' })
  @ApiCreatedResponse({ type: TaskDependencyResponseDto })
  addDependency(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dependsOnId', ParseUUIDPipe) dependsOnId: string,
  ): Promise<TaskDependencyResponseDto> {
    return this.tasks.addDependency(user, id, dependsOnId);
  }

  @Delete(':id/dependencies/:dependsOnId')
  @RequirePermissions('tasks:write')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  removeDependency(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('dependsOnId', ParseUUIDPipe) dependsOnId: string,
  ): Promise<void> {
    return this.tasks.removeDependency(user, id, dependsOnId);
  }
}
