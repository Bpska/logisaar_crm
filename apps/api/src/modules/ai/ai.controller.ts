import { Body, Controller, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { StaffOnlyGuard } from '../../common/guards/staff-only.guard';
import type { RequestUser } from '../../common/types/request-user';
import { TaskResponseDto } from '../tasks/dto/task.dto';
import { AiFeaturesService } from './ai-features.service';
import {
  AiDraftReplyResponseDto,
  AiDraftResponseDto,
  AiExtractTasksResponseDto,
  AiLeadScoreSuggestionDto,
  AiNextActionResponseDto,
  ApplyExtractedTasksDto,
  DraftProposalTextDto,
  DraftReplyDto,
  ExtractTasksDto,
  NextActionParamsDto,
  SummarizeClientDto,
} from './dto/ai.dto';

/**
 * AI assistant (module 13). Every endpoint returns a draft/suggestion and logs the call to
 * ai_call_logs; nothing is sent or saved. `POST /ai/extract-tasks/apply` is the explicit human
 * approval step that creates tasks; a suggested lead score is applied via `PATCH /leads/:id`.
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(StaffOnlyGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiFeaturesService) {}

  @Post('summarize-client/:clientId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:read', 'clients:read')
  @ApiOkResponse({ type: AiDraftResponseDto })
  summarizeClient(
    @CurrentUser() user: RequestUser,
    @Param('clientId', ParseUUIDPipe) clientId: string,
    @Body() dto: SummarizeClientDto,
  ): Promise<AiDraftResponseDto> {
    return this.ai.summarizeClient(user, clientId, dto);
  }

  @Post('draft-reply')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:read', 'comms:read')
  @ApiOkResponse({ type: AiDraftReplyResponseDto })
  draftReply(@CurrentUser() user: RequestUser, @Body() dto: DraftReplyDto): Promise<AiDraftReplyResponseDto> {
    return this.ai.draftReply(user, dto);
  }

  @Post('draft-proposal-text')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:read', 'proposals:read')
  @ApiOkResponse({ type: AiDraftResponseDto })
  draftProposalText(@CurrentUser() user: RequestUser, @Body() dto: DraftProposalTextDto): Promise<AiDraftResponseDto> {
    return this.ai.draftProposalText(user, dto);
  }

  @Post('score-lead/:leadId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:read', 'leads:read')
  @ApiOkResponse({ type: AiLeadScoreSuggestionDto })
  scoreLead(@CurrentUser() user: RequestUser, @Param('leadId', ParseUUIDPipe) leadId: string): Promise<AiLeadScoreSuggestionDto> {
    return this.ai.scoreLead(user, leadId);
  }

  /** The entity's own `<plural>:read` permission is checked in the service. */
  @Post('next-best-action/:entityType/:entityId')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:read')
  @ApiOkResponse({ type: AiNextActionResponseDto })
  nextBestAction(@CurrentUser() user: RequestUser, @Param() params: NextActionParamsDto): Promise<AiNextActionResponseDto> {
    return this.ai.nextBestAction(user, params);
  }

  @Post('extract-tasks')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('ai:read', 'tasks:read')
  @ApiOkResponse({ type: AiExtractTasksResponseDto })
  extractTasks(@CurrentUser() user: RequestUser, @Body() dto: ExtractTasksDto): Promise<AiExtractTasksResponseDto> {
    return this.ai.extractTasks(user, dto);
  }

  @Post('extract-tasks/apply')
  @RequirePermissions('ai:write', 'tasks:write')
  @ApiCreatedResponse({ type: TaskResponseDto, isArray: true })
  applyExtractedTasks(@CurrentUser() user: RequestUser, @Body() dto: ApplyExtractedTasksDto): Promise<TaskResponseDto[]> {
    return this.ai.applyExtractedTasks(user, dto);
  }
}
