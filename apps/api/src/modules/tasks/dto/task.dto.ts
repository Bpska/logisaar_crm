import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { TASK_PRIORITIES, TASK_STATUSES } from '@logisaar/shared-types';
import type { ChecklistItemDto as ChecklistItemShape, TaskCommentDto, TaskDto, TaskPriority, TaskStatus, UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';
import { ChecklistItemDto } from '../checklist';

// ----- Input -------------------------------------------------------------------

export class CreateTaskDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(300) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10000) description?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() projectId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() milestoneId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() parentTaskId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() assigneeId?: string | null;
  @ApiPropertyOptional({ enum: TASK_STATUSES }) @IsOptional() @IsIn(TASK_STATUSES) status?: TaskStatus;
  @ApiPropertyOptional({ enum: TASK_PRIORITIES }) @IsOptional() @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() startDate?: Date | null;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() dueDate?: Date | null;
  @ApiPropertyOptional({ description: 'Hours, up to 2 decimals' }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999.99) estimateHours?: number | null;
  @ApiPropertyOptional({ type: [ChecklistItemDto] }) @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ChecklistItemDto) checklist?: ChecklistItemDto[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true }) labels?: string[];
  @ApiPropertyOptional({ description: 'Kanban position within the status column; appended to the end when omitted' }) @IsOptional() @Type(() => Number) @IsNumber() position?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isClientVisible?: boolean;
}

export class UpdateTaskDto extends PartialType(CreateTaskDto) {}

export class MoveTaskDto {
  @ApiProperty({ enum: TASK_STATUSES }) @IsIn(TASK_STATUSES) status: TaskStatus;
  @ApiProperty({ description: 'Float position inside the destination column (neighbour average)' }) @Type(() => Number) @IsNumber() position: number;
}

export class ReplaceChecklistDto {
  @ApiProperty({ type: [ChecklistItemDto] }) @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ChecklistItemDto) items: ChecklistItemDto[];
}

export class UpdateChecklistItemDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() done?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(500) text?: string;
}

export class CreateTaskCommentDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(10000) body: string;
  @ApiPropertyOptional({ format: 'uuid', isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) mentions?: string[];
}

// ----- Queries -----------------------------------------------------------------

export class ListTasksQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: TASK_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(TASK_STATUSES, { each: true }) status?: TaskStatus[];
  @ApiPropertyOptional({ enum: TASK_PRIORITIES, isArray: true }) @IsOptional() @ToArray() @IsIn(TASK_PRIORITIES, { each: true }) priority?: TaskPriority[];
  @ApiPropertyOptional({ description: 'User id, or `unassigned`' }) @IsOptional() @EmptyToUndefined() @IsString() assigneeId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() milestoneId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() parentTaskId?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() dueFrom?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() dueTo?: Date;
  @ApiPropertyOptional({ type: [String], description: 'Matches tasks carrying ANY of these labels' }) @IsOptional() @ToArray() @IsString({ each: true }) labels?: string[];
  @ApiPropertyOptional({ description: 'Only tasks assigned to the caller' }) @IsOptional() @ToBoolean() @IsBoolean() mine?: boolean;
  @ApiPropertyOptional({ description: 'Past due and not done' }) @IsOptional() @ToBoolean() @IsBoolean() overdue?: boolean;
}

export class ListTaskCommentsQueryDto extends ListQueryDto {}

// ----- Responses ---------------------------------------------------------------

export class TaskResponseDto implements TaskDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty({ nullable: true, type: String }) projectId: string | null;
  @ApiProperty({ nullable: true, type: Object }) project: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) milestoneId: string | null;
  @ApiProperty({ nullable: true, type: String }) parentTaskId: string | null;
  @ApiProperty({ nullable: true, type: String }) assigneeId: string | null;
  @ApiProperty({ nullable: true, type: Object }) assignee: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) createdById: string | null;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ enum: TASK_STATUSES }) status: TaskStatus;
  @ApiProperty({ enum: TASK_PRIORITIES }) priority: TaskPriority;
  @ApiProperty({ nullable: true, type: String }) startDate: string | null;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
  @ApiProperty({ nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Decimal hours' }) estimateHours: string | null;
  @ApiProperty({ type: [ChecklistItemDto] }) checklist: ChecklistItemShape[];
  @ApiProperty({ type: [String] }) labels: string[];
  @ApiProperty() position: number;
  @ApiProperty() isClientVisible: boolean;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
  @ApiPropertyOptional({
    type: [String],
    description: 'Set only when the task was just moved to done while one or more dependencies are still open (non-blocking warning).',
  })
  incompleteDependencies?: string[];
}

export class TaskDependencyResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) taskId: string;
  @ApiProperty({ format: 'uuid' }) dependsOnId: string;
  @ApiProperty({ type: Object }) dependsOn: { id: string; title: string; status: TaskStatus };
  @ApiProperty() createdAt: string;
}

export class TaskCommentResponseDto implements TaskCommentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) taskId: string;
  @ApiProperty() body: string;
  @ApiProperty({ type: [String] }) mentions: string[];
  @ApiProperty({ nullable: true, type: Object }) author: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) editedAt: string | null;
  @ApiProperty() createdAt: string;
}
