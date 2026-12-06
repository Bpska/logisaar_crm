import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ASSIGNMENT_STRATEGIES, DUPLICATE_RESOLUTIONS, LEAD_IMPORT_FIELDS, LEAD_SOURCES, REMINDER_STATUSES, SERVICE_TYPES } from '@logisaar/shared-types';
import type {
  AssignmentStrategy,
  DuplicateResolutionChoice,
  LeadAssignmentConditions,
  LeadAssignmentRuleDto,
  LeadImportField,
  LeadReminderDto,
  LeadScoreBreakdown,
  LeadSource,
  ReminderStatus,
  ServiceType,
} from '@logisaar/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';
import { LeadResponseDto, UserRefDto } from './lead-response.dto';

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const ToMoneyString = () => Transform(({ value }) => (typeof value === 'number' ? String(value) : value));

// ----- Assignment rules ------------------------------------------------------

export class AssignmentConditionsDto implements LeadAssignmentConditions {
  @ApiPropertyOptional({ enum: LEAD_SOURCES, isArray: true }) @IsOptional() @IsArray() @ArrayUnique() @IsIn(LEAD_SOURCES, { each: true }) sources?: LeadSource[];
  @ApiPropertyOptional({ enum: SERVICE_TYPES, isArray: true }) @IsOptional() @IsArray() @ArrayUnique() @IsIn(SERVICE_TYPES, { each: true }) services?: ServiceType[];
  @ApiPropertyOptional({ example: '100000' }) @IsOptional() @ToMoneyString() @Matches(MONEY) minBudget?: string;
  @ApiPropertyOptional({ example: '500000' }) @IsOptional() @ToMoneyString() @Matches(MONEY) maxBudget?: string;
}

export class CreateAssignmentRuleDto {
  @ApiProperty({ example: 'Round-robin Sales team' }) @IsString() @MinLength(2) @MaxLength(120) name: string;

  @ApiPropertyOptional({ enum: ASSIGNMENT_STRATEGIES, default: 'round_robin' })
  @IsOptional()
  @IsIn(ASSIGNMENT_STRATEGIES)
  strategy?: AssignmentStrategy;

  @ApiPropertyOptional({ default: 100, description: 'Lower runs first' }) @IsOptional() @IsInt() @Min(0) @Max(10000) priority?: number;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;

  @ApiPropertyOptional({ type: AssignmentConditionsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AssignmentConditionsDto)
  conditions?: AssignmentConditionsDto;

  @ApiPropertyOptional({ format: 'uuid', description: 'Round-robin pool (defaults to the "Sales" team)' })
  @IsOptional()
  @IsUUID()
  targetTeamId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', description: 'Fixed assignee for strategy=rule' })
  @IsOptional()
  @IsUUID()
  targetUserId?: string | null;
}

export class UpdateAssignmentRuleDto extends PartialType(CreateAssignmentRuleDto) {}

export class ListAssignmentRulesQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

class TeamRefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
}

export class AssignmentRuleResponseDto implements LeadAssignmentRuleDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: ASSIGNMENT_STRATEGIES }) strategy: AssignmentStrategy;
  @ApiProperty() priority: number;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ type: AssignmentConditionsDto }) conditions: LeadAssignmentConditions;
  @ApiProperty({ nullable: true, type: String }) targetTeamId: string | null;
  @ApiProperty({ nullable: true, type: TeamRefDto }) targetTeam: TeamRefDto | null;
  @ApiProperty({ nullable: true, type: String }) targetUserId: string | null;
  @ApiProperty({ nullable: true, type: UserRefDto }) targetUser: UserRefDto | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

// ----- Reminders -------------------------------------------------------------

export class CreateReminderDto {
  @ApiProperty({ example: 'Call back about SEO proposal' }) @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) note?: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) @Type(() => Date) @IsDate() dueAt: Date;
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the lead owner, then the caller' }) @IsOptional() @IsUUID() userId?: string | null;
}

export class UpdateReminderDto extends PartialType(CreateReminderDto) {
  @ApiPropertyOptional({ enum: REMINDER_STATUSES }) @IsOptional() @IsIn(REMINDER_STATUSES) status?: ReminderStatus;
}

export class ListRemindersQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: REMINDER_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(REMINDER_STATUSES, { each: true }) status?: ReminderStatus[];
}

export class ReminderResponseDto implements LeadReminderDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) leadId: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) note: string | null;
  @ApiProperty() dueAt: string;
  @ApiProperty({ enum: REMINDER_STATUSES }) status: ReminderStatus;
  @ApiProperty() overdue: boolean;
  @ApiProperty({ nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ nullable: true, type: UserRefDto }) user: UserRefDto | null;
  @ApiProperty() createdAt: string;
}

export class ListOverdueLeadsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'User id, or `me`' }) @IsOptional() @EmptyToUndefined() @IsString() ownerId?: string;
}

// ----- Scoring -----------------------------------------------------------------

export class ScoreBreakdownDto implements LeadScoreBreakdown {
  @ApiProperty() score: number;
  @ApiProperty({ description: 'Source quality, max 30' }) source: number;
  @ApiProperty({ description: 'Budget band, max 30' }) budget: number;
  @ApiProperty({ description: 'Touches + recency, max 30' }) engagement: number;
  @ApiProperty({ description: 'Profile completeness, max 10' }) profile: number;
}

export class LeadScoreResponseDto {
  @ApiProperty({ type: LeadResponseDto }) lead: LeadResponseDto;
  @ApiProperty({ type: ScoreBreakdownDto }) breakdown: ScoreBreakdownDto;
}

// ----- Import --------------------------------------------------------------------

/** Multipart text fields that accompany the `file` part. */
export class ImportLeadsDto {
  @ApiPropertyOptional({ description: 'JSON object { leadField: "Column header" }; defaults to auto-detected mapping', example: '{"name":"Full Name","email":"Email"}' })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  mapping?: string;

  @ApiPropertyOptional({ enum: LEAD_SOURCES, description: 'Source for rows without a source column' })
  @IsOptional()
  @IsIn(LEAD_SOURCES)
  source?: LeadSource;

  @ApiPropertyOptional({ format: 'uuid', description: 'Owner for imported leads (skips auto-assign)' })
  @IsOptional()
  @EmptyToUndefined()
  @IsUUID()
  ownerId?: string;
}

export class DuplicateDecisionDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() duplicateId: string;
  @ApiProperty({ enum: DUPLICATE_RESOLUTIONS }) @IsIn(DUPLICATE_RESOLUTIONS) action: DuplicateResolutionChoice;
}

export class ResolveImportDto {
  @ApiPropertyOptional({ type: [DuplicateDecisionDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => DuplicateDecisionDto)
  decisions?: DuplicateDecisionDto[];

  @ApiPropertyOptional({ enum: DUPLICATE_RESOLUTIONS, description: 'Applied to every still-pending duplicate not listed in decisions' })
  @IsOptional()
  @IsIn(DUPLICATE_RESOLUTIONS)
  defaultAction?: DuplicateResolutionChoice;
}

export const IMPORT_FIELD_SET = new Set<string>(LEAD_IMPORT_FIELDS);
export type ImportMapping = Partial<Record<LeadImportField, string>>;
