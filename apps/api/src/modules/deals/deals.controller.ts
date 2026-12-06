import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import { ApiPaginatedResponse } from '../../common/pagination/api-paginated-response.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { DealsService } from './deals.service';
import {
  CreateDealDto,
  CreatePipelineDto,
  DealResponseDto,
  ListDealsQueryDto,
  ListPipelinesQueryDto,
  MoveDealDto,
  PipelineResponseDto,
  PipelineStageResponseDto,
  PipelineSummaryQueryDto,
  PipelineSummaryResponseDto,
  ReorderStagesDto,
  StageInputDto,
  UpdateDealDto,
  UpdatePipelineDto,
  UpdateStageDto,
} from './dto/deal.dto';
import { PipelinesService } from './pipelines.service';

@ApiTags('deals')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Deal not found' })
@UseGuards(StaffOnlyGuard)
@Controller('deals')
export class DealsController {
  constructor(private readonly deals: DealsService) {}

  @Get()
  @RequirePermissions('deals:read')
  @ApiOperation({ summary: 'List deals (filter by pipelineId, stageId, status, ownerId, value / close-date range)' })
  @ApiPaginatedResponse(DealResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListDealsQueryDto): Promise<PaginatedResponse<DealResponseDto>> {
    return this.deals.list(user, query);
  }

  @Get('pipeline-summary')
  @RequirePermissions('deals:read')
  @ApiOperation({ summary: 'Deal count, value and weighted value (value x probability) per stage, plus the open weighted forecast' })
  @ApiOkResponse({ type: PipelineSummaryResponseDto })
  pipelineSummary(@CurrentUser() user: RequestUser, @Query() query: PipelineSummaryQueryDto): Promise<PipelineSummaryResponseDto> {
    return this.deals.pipelineSummary(user, query);
  }

  @Get(':id')
  @RequirePermissions('deals:read')
  @ApiOkResponse({ type: DealResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<DealResponseDto> {
    return this.deals.get(user, id);
  }

  @Post()
  @RequirePermissions('deals:write')
  @ApiCreatedResponse({ type: DealResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreateDealDto): Promise<DealResponseDto> {
    return this.deals.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('deals:write')
  @ApiOperation({ summary: 'Update a deal. Sending `stageId` moves it (probability / won / lost follow the stage).' })
  @ApiOkResponse({ type: DealResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDealDto): Promise<DealResponseDto> {
    return this.deals.update(user, id, dto);
  }

  @Patch(':id/move')
  @RequirePermissions('deals:write')
  @ApiOperation({ summary: 'Kanban move: change stage and/or float position (midpoint of neighbours; appended when omitted)' })
  @ApiOkResponse({ type: DealResponseDto })
  move(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveDealDto): Promise<DealResponseDto> {
    return this.deals.move(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('deals:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.deals.remove(user, id);
  }
}

/** Pipelines have no permission of their own: they use `deals:*`. */
@ApiTags('pipelines')
@ApiBearerAuth()
@ApiNotFoundResponse({ description: 'Pipeline or stage not found' })
@UseGuards(StaffOnlyGuard)
@Controller('pipelines')
export class PipelinesController {
  constructor(private readonly pipelines: PipelinesService) {}

  @Get()
  @RequirePermissions('deals:read')
  @ApiOperation({ summary: 'List pipelines with their ordered stages' })
  @ApiPaginatedResponse(PipelineResponseDto)
  list(@CurrentUser() user: RequestUser, @Query() query: ListPipelinesQueryDto): Promise<PaginatedResponse<PipelineResponseDto>> {
    return this.pipelines.list(user, query);
  }

  @Get(':id')
  @RequirePermissions('deals:read')
  @ApiOkResponse({ type: PipelineResponseDto })
  get(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<PipelineResponseDto> {
    return this.pipelines.get(user, id);
  }

  @Post()
  @RequirePermissions('deals:write')
  @ApiOperation({ summary: 'Create a pipeline (default stages are added when `stages` is omitted)' })
  @ApiCreatedResponse({ type: PipelineResponseDto })
  create(@CurrentUser() user: RequestUser, @Body() dto: CreatePipelineDto): Promise<PipelineResponseDto> {
    return this.pipelines.create(user, dto);
  }

  @Patch(':id')
  @RequirePermissions('deals:write')
  @ApiOkResponse({ type: PipelineResponseDto })
  update(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePipelineDto): Promise<PipelineResponseDto> {
    return this.pipelines.update(user, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('deals:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  remove(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.pipelines.remove(user, id);
  }

  @Post(':id/stages')
  @RequirePermissions('deals:write')
  @ApiCreatedResponse({ type: PipelineStageResponseDto })
  addStage(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StageInputDto): Promise<PipelineStageResponseDto> {
    return this.pipelines.addStage(user, id, dto);
  }

  @Put(':id/stages/order')
  @RequirePermissions('deals:write')
  @ApiOperation({ summary: 'Reorder stages: send every stage id in the new order' })
  @ApiOkResponse({ type: PipelineResponseDto })
  reorder(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderStagesDto): Promise<PipelineResponseDto> {
    return this.pipelines.reorderStages(user, id, dto);
  }

  @Patch(':id/stages/:stageId')
  @RequirePermissions('deals:write')
  @ApiOkResponse({ type: PipelineStageResponseDto })
  updateStage(
    @CurrentUser() user: RequestUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('stageId', ParseUUIDPipe) stageId: string,
    @Body() dto: UpdateStageDto,
  ): Promise<PipelineStageResponseDto> {
    return this.pipelines.updateStage(user, id, stageId, dto);
  }

  @Delete(':id/stages/:stageId')
  @RequirePermissions('deals:delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  removeStage(@CurrentUser() user: RequestUser, @Param('id', ParseUUIDPipe) id: string, @Param('stageId', ParseUUIDPipe) stageId: string): Promise<void> {
    return this.pipelines.removeStage(user, id, stageId);
  }
}
