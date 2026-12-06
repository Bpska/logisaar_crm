import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import type { UserRef } from '@logisaar/shared-types';
import { AutomationRunStatus, AutomationTrigger, EntityType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';
import { ACTION_TYPES } from '../lib/actions';
import type { ActionType } from '../lib/actions';

export const AUTOMATION_TRIGGERS = Object.values(AutomationTrigger) as AutomationTrigger[];
export const AUTOMATION_RUN_STATUSES = Object.values(AutomationRunStatus) as AutomationRunStatus[];

export class AutomationActionDto {
  @ApiProperty({ enum: ACTION_TYPES }) @IsIn(ACTION_TYPES) type: ActionType;
  @ApiPropertyOptional({ type: Object, description: 'Action parameters; `{{entity.name}}` style placeholders are rendered in text params' })
  @IsOptional()
  @IsObject()
  params?: Record<string, unknown>;
}

export class CreateAutomationDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiProperty({ enum: AUTOMATION_TRIGGERS }) @IsIn(AUTOMATION_TRIGGERS) trigger: AutomationTrigger;
  @ApiPropertyOptional({
    type: Object,
    description: '{ all?: Node[], any?: Node[] } where Node = { field, op: eq|neq|in|gt|lt|contains, value } or a nested group',
    example: { all: [{ field: 'source', op: 'eq', value: 'website' }, { field: 'score', op: 'gt', value: 40 }] },
  })
  @IsOptional()
  @IsObject()
  conditions?: Record<string, unknown>;
  @ApiProperty({ type: [AutomationActionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AutomationActionDto)
  actions: AutomationActionDto[];
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateAutomationDto extends PartialType(CreateAutomationDto) {}

export class ListAutomationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: AUTOMATION_TRIGGERS, isArray: true }) @IsOptional() @ToArray() @IsIn(AUTOMATION_TRIGGERS, { each: true }) trigger?: AutomationTrigger[];
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

export class ListAutomationRunsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: AUTOMATION_RUN_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(AUTOMATION_RUN_STATUSES, { each: true }) status?: AutomationRunStatus[];
  @ApiPropertyOptional() @IsOptional() @EmptyToUndefined() @IsString() entityId?: string;
}

export class AutomationResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true }) description: string | null;
  @ApiProperty({ enum: AUTOMATION_TRIGGERS }) trigger: AutomationTrigger;
  @ApiProperty({ type: Object }) conditions: Record<string, unknown>;
  @ApiProperty({ type: [AutomationActionDto] }) actions: AutomationActionDto[];
  @ApiProperty() isActive: boolean;
  @ApiProperty() runCount: number;
  @ApiProperty({ nullable: true }) lastRunAt: string | null;
  @ApiProperty({ nullable: true, type: Object }) createdBy: UserRef | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class TriggerFieldDto {
  @ApiProperty() field: string;
  @ApiProperty() label: string;
  @ApiProperty({ enum: ['string', 'number', 'boolean', 'date', 'array'] }) type: string;
  @ApiProperty({ type: [String] }) ops: string[];
  @ApiPropertyOptional({ type: [String] }) options?: string[];
}

export class TriggerCatalogueEntryDto {
  @ApiProperty({ enum: AUTOMATION_TRIGGERS }) trigger: AutomationTrigger;
  @ApiProperty() label: string;
  @ApiProperty({ type: [TriggerFieldDto] }) fields: TriggerFieldDto[];
}

export class ActionParamSchemaDto {
  @ApiProperty() name: string;
  @ApiProperty() label: string;
  @ApiProperty({ enum: ['string', 'text', 'object', 'user_picker', 'team_picker', 'template_picker'] }) type: string;
  @ApiProperty() required: boolean;
  @ApiPropertyOptional() description?: string;
}

export class ActionTypeCatalogueEntryDto {
  @ApiProperty({ enum: ACTION_TYPES }) type: ActionType;
  @ApiProperty() label: string;
  @ApiProperty() description: string;
  @ApiProperty({ type: [ActionParamSchemaDto] }) params: ActionParamSchemaDto[];
}

export class AutomationRunResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() automationId: string;
  @ApiProperty({ enum: AUTOMATION_RUN_STATUSES }) status: AutomationRunStatus;
  @ApiProperty({ enum: Object.values(EntityType), nullable: true }) entityType: EntityType | null;
  @ApiProperty({ nullable: true }) entityId: string | null;
  @ApiProperty({ nullable: true }) startedAt: string | null;
  @ApiProperty({ nullable: true }) finishedAt: string | null;
  @ApiProperty({ nullable: true, type: Object }) result: Record<string, unknown> | null;
  @ApiProperty({ nullable: true }) error: string | null;
  @ApiProperty() createdAt: string;
}
