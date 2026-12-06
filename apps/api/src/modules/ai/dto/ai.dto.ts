import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AI_NEXT_ACTION_ENTITIES,
  AI_REPLY_TONES,
  type AiDraftReplyResponse,
  type AiDraftResponse,
  type AiExtractedTaskSuggestion,
  type AiExtractTasksResponse,
  type AiLeadScoreSuggestion,
  type AiNextActionEntity,
  type AiNextActionHint,
  type AiNextActionResponse,
  type AiReplyTone,
} from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export const MAX_NOTES_LENGTH = 20_000;
export const MAX_APPLY_TASKS = 20;

export class SummarizeClientDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 365, default: 90, description: 'Look-back window for activity' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number;
}

export class DraftReplyDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  conversationId: string;

  @ApiPropertyOptional({ enum: AI_REPLY_TONES, default: 'friendly' })
  @IsOptional()
  @IsIn(AI_REPLY_TONES)
  tone?: AiReplyTone;
}

/** Exactly one of proposalId / dealId (checked in the service). */
export class DraftProposalTextDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  proposalId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  dealId?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class NextActionParamsDto {
  @ApiProperty({ enum: AI_NEXT_ACTION_ENTITIES })
  @IsIn(AI_NEXT_ACTION_ENTITIES)
  entityType: AiNextActionEntity;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  entityId: string;
}

export class ExtractTasksDto {
  @ApiProperty({ maxLength: MAX_NOTES_LENGTH, description: 'Free-text meeting notes, one action item per line works best' })
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_NOTES_LENGTH)
  notes: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  projectId?: string;
}

export class ApplyExtractedTaskDto {
  @ApiProperty({ maxLength: 300 })
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  title: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Resolved by the human from the suggestion\'s assigneeHint' })
  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dueDate?: Date;
}

export class ApplyExtractedTasksDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  projectId: string;

  @ApiProperty({ type: [ApplyExtractedTaskDto], maxItems: MAX_APPLY_TASKS })
  @ValidateNested({ each: true })
  @Type(() => ApplyExtractedTaskDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_APPLY_TASKS)
  tasks: ApplyExtractedTaskDto[];
}

// ----- Responses -------------------------------------------------------------

export class AiDraftResponseDto implements AiDraftResponse {
  @ApiProperty({ format: 'uuid' }) callLogId: string;
  @ApiProperty() provider: string;
  @ApiProperty({ nullable: true, type: String }) model: string | null;
  @ApiProperty({ description: 'Draft text. Nothing has been sent or saved.' }) draft: string;
}

export class AiDraftReplyResponseDto extends AiDraftResponseDto implements AiDraftReplyResponse {
  @ApiProperty({ format: 'uuid' }) conversationId: string;
  @ApiProperty() channel: string;
  @ApiProperty({ enum: AI_REPLY_TONES }) tone: AiReplyTone;
}

export class AiLeadScoreSuggestionDto implements AiLeadScoreSuggestion {
  @ApiProperty({ format: 'uuid' }) callLogId: string;
  @ApiProperty() provider: string;
  @ApiProperty({ nullable: true, type: String }) model: string | null;
  @ApiProperty({ format: 'uuid' }) leadId: string;
  @ApiProperty() currentScore: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) suggestedScore: number;
  @ApiProperty({ type: [String] }) rationale: string[];
  @ApiProperty({ type: Object, description: 'Apply with PATCH /leads/:id { score }' })
  apply: { method: 'PATCH'; path: string; body: { score: number } };
}

export class AiNextActionResponseDto implements AiNextActionResponse {
  @ApiProperty({ format: 'uuid' }) callLogId: string;
  @ApiProperty() provider: string;
  @ApiProperty({ nullable: true, type: String }) model: string | null;
  @ApiProperty({ enum: AI_NEXT_ACTION_ENTITIES }) entityType: AiNextActionEntity;
  @ApiProperty({ format: 'uuid' }) entityId: string;
  @ApiProperty() action: string;
  @ApiProperty({ nullable: true, type: Object }) hint: AiNextActionHint | null;
}

export class AiExtractTasksResponseDto implements AiExtractTasksResponse {
  @ApiProperty({ format: 'uuid' }) callLogId: string;
  @ApiProperty() provider: string;
  @ApiProperty({ nullable: true, type: String }) model: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) projectId: string | null;
  @ApiProperty({ type: Object, isArray: true }) tasks: AiExtractedTaskSuggestion[];
}
