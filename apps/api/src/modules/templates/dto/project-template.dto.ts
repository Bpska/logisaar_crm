import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { TASK_PRIORITIES } from '@logisaar/shared-types';
import type { TaskPriority } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';
import { ChecklistItemDto } from '../../tasks/checklist';
import type { ChecklistItem } from '../../tasks/checklist';


export class MilestoneBlueprintDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty({ description: 'Days after the project start' }) @IsInt() @Min(0) @Max(3650) offsetDays: number;
}

export class TemplateTaskInputDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) description?: string | null;
  @ApiPropertyOptional({ enum: TASK_PRIORITIES }) @IsOptional() @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999) estimateHours?: number | null;
  @ApiPropertyOptional({ description: 'Days after the project start' }) @IsOptional() @IsInt() @Min(0) @Max(3650) dueOffsetDays?: number;
  @ApiPropertyOptional({ description: 'Must match a milestone name; created when missing' }) @IsOptional() @IsString() @MaxLength(200) milestoneName?: string | null;
  @ApiPropertyOptional({ type: [ChecklistItemDto] }) @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ChecklistItemDto) checklist?: ChecklistItemDto[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true }) labels?: string[];
}

export class CreateProjectTemplateDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() serviceId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3650) durationDays?: number | null;
  @ApiPropertyOptional({ type: [MilestoneBlueprintDto] }) @IsOptional() @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => MilestoneBlueprintDto) milestones?: MilestoneBlueprintDto[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional({ type: [TemplateTaskInputDto] }) @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => TemplateTaskInputDto) tasks?: TemplateTaskInputDto[];
}

/** `tasks`, when present, replaces the template's tasks. */
export class UpdateProjectTemplateDto extends PartialType(CreateProjectTemplateDto) {}

export class ListProjectTemplatesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() serviceId?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

export class TemplateTaskResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ enum: TASK_PRIORITIES }) priority: TaskPriority;
  @ApiProperty({ nullable: true, type: String }) estimateHours: string | null;
  @ApiProperty() dueOffsetDays: number;
  @ApiProperty({ nullable: true, type: String }) milestoneName: string | null;
  @ApiProperty({ type: Object, isArray: true }) checklist: ChecklistItem[];
  @ApiProperty({ type: [String] }) labels: string[];
  @ApiProperty() position: number;
}

export class ProjectTemplateResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty({ nullable: true, type: Object }) service: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: Number }) durationDays: number | null;
  @ApiProperty({ type: [MilestoneBlueprintDto] }) milestones: { name: string; offsetDays: number }[];
  @ApiProperty() isActive: boolean;
  @ApiProperty({ type: [TemplateTaskResponseDto] }) tasks: TemplateTaskResponseDto[];
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
