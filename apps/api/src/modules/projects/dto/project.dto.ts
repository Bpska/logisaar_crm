import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { PROJECT_STATUSES, TASK_PRIORITIES } from '@logisaar/shared-types';
import type { ProjectStatus, ServiceType, TaskPriority, UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

export const MILESTONE_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export const APPROVAL_STATUSES = ['not_required', 'pending', 'approved', 'changes_requested'] as const;
export const RISK_LEVELS = ['none', 'low', 'medium', 'high'] as const;
export const WEEKLY_UPDATE_CHANNELS = ['email', 'whatsapp', 'both'] as const;

// ----- Projects --------------------------------------------------------------

export class CreateProjectDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientId: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() serviceId?: string | null;
  @ApiPropertyOptional({ example: 'KIMS-WEB', description: 'Unique per organization' }) @IsOptional() @Matches(/^[A-Za-z0-9][A-Za-z0-9-_]{1,31}$/, { message: 'code must be 2-32 letters, digits, - or _' }) code?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) description?: string | null;
  @ApiPropertyOptional({ enum: PROJECT_STATUSES }) @IsOptional() @IsIn(PROJECT_STATUSES) status?: ProjectStatus;
  @ApiPropertyOptional({ enum: TASK_PRIORITIES }) @IsOptional() @IsIn(TASK_PRIORITIES) priority?: TaskPriority;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() startDate?: Date | null;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() dueDate?: Date | null;
  @ApiPropertyOptional({ description: 'INR decimal string' }) @IsOptional() @IsMoney() budget?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() managerId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isClientVisible?: boolean;
  @ApiPropertyOptional({ format: 'uuid', isArray: true, description: 'Extra project members (the manager is always added)' }) @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) memberIds?: string[];
}

export class UpdateProjectDto extends PartialType(OmitType(CreateProjectDto, ['memberIds'] as const)) {}

export class CreateProjectFromTemplateDto extends OmitType(CreateProjectDto, ['description', 'serviceId'] as const) {
  @ApiProperty({ format: 'uuid' }) @IsUUID() templateId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) description?: string | null;
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the template service' }) @IsOptional() @IsUUID() serviceId?: string | null;
  @ApiPropertyOptional({ format: 'uuid', description: 'Assignee for every generated task' }) @IsOptional() @IsUUID() taskAssigneeId?: string | null;
}

export class ListProjectsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() serviceId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() managerId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Projects this user is a member of' }) @IsOptional() @EmptyToUndefined() @IsUUID() memberId?: string;
  @ApiPropertyOptional({ enum: PROJECT_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(PROJECT_STATUSES, { each: true }) status?: ProjectStatus[];
  @ApiPropertyOptional({ enum: TASK_PRIORITIES, isArray: true }) @IsOptional() @ToArray() @IsIn(TASK_PRIORITIES, { each: true }) priority?: TaskPriority[];
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() dueFrom?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() dueTo?: Date;
  @ApiPropertyOptional({ description: 'Only projects past their due date that are not completed / cancelled' }) @IsOptional() @ToBoolean() @IsBoolean() overdue?: boolean;
}

export class ProjectMemberResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty({ nullable: true, type: Object }) user: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) role: string | null;
}

export class ProjectResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) code: string | null;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ type: Object }) client: { id: string; name: string };
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty({ nullable: true, type: Object }) service: { id: string; name: string; type: ServiceType } | null;
  @ApiProperty({ nullable: true, type: String }) templateId: string | null;
  @ApiProperty({ nullable: true, type: String }) managerId: string | null;
  @ApiProperty({ nullable: true, type: Object }) manager: UserRef | null;
  @ApiProperty({ enum: PROJECT_STATUSES }) status: ProjectStatus;
  @ApiProperty({ enum: TASK_PRIORITIES }) priority: TaskPriority;
  @ApiProperty({ nullable: true, type: String }) startDate: string | null;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
  @ApiProperty({ nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) budget: string | null;
  @ApiProperty({ minimum: 0, maximum: 100 }) progressPercent: number;
  @ApiProperty() isClientVisible: boolean;
  @ApiProperty({ enum: RISK_LEVELS }) riskLevel: (typeof RISK_LEVELS)[number];
  @ApiProperty({ nullable: true, type: String }) riskComputedAt: string | null;
  @ApiProperty({ type: [ProjectMemberResponseDto] }) members: ProjectMemberResponseDto[];
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class FromTemplateResponseDto {
  @ApiProperty({ type: ProjectResponseDto }) project: ProjectResponseDto;
  @ApiProperty() milestoneCount: number;
  @ApiProperty() taskCount: number;
}

// ----- Gantt / calendar --------------------------------------------------------

export class GanttTaskDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) milestoneId: string | null;
  @ApiProperty({ nullable: true, type: String }) startDate: string | null;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
  @ApiProperty() status: string;
  @ApiProperty({ type: [String] }) dependsOn: string[];
}

export class GanttMilestoneDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
  @ApiProperty() status: string;
}

export class GanttResponseDto {
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty({ type: [GanttMilestoneDto] }) milestones: GanttMilestoneDto[];
  @ApiProperty({ type: [GanttTaskDto] }) tasks: GanttTaskDto[];
}

export class ListCalendarQueryDto {
  @ApiPropertyOptional({ example: '2026-11', description: 'YYYY-MM; defaults to the current month' }) @IsOptional() @Matches(/^\d{4}-\d{2}$/) month?: string;
}

export class CalendarItemDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ['task', 'milestone'] }) type: 'task' | 'milestone';
  @ApiProperty() title: string;
  @ApiProperty() date: string;
  @ApiProperty() status: string;
}

export class CalendarResponseDto {
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty() month: string;
  @ApiProperty({ type: [CalendarItemDto] }) items: CalendarItemDto[];
}

// ----- Weekly update (AI-drafted, human approved) ------------------------------

export class WeeklyUpdateDraftResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty() content: string;
  @ApiProperty() generatedAt: string;
  @ApiProperty({ nullable: true, type: String }) approvedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) approvedById: string | null;
  @ApiProperty({ nullable: true, type: String }) sentAt: string | null;
  @ApiProperty({ nullable: true, enum: WEEKLY_UPDATE_CHANNELS }) channel: string | null;
  @ApiProperty() createdAt: string;
}

export class SendWeeklyUpdateDto {
  @ApiProperty({ enum: WEEKLY_UPDATE_CHANNELS }) @IsIn(WEEKLY_UPDATE_CHANNELS) channel: (typeof WEEKLY_UPDATE_CHANNELS)[number];
}

// ----- Milestones ------------------------------------------------------------

export class CreateMilestoneDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional({ enum: MILESTONE_STATUSES }) @IsOptional() @IsIn(MILESTONE_STATUSES) status?: (typeof MILESTONE_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() dueDate?: Date | null;
  @ApiPropertyOptional({ description: 'Billable amount, INR decimal string' }) @IsOptional() @IsMoney() amount?: string | null;
  @ApiPropertyOptional({ enum: APPROVAL_STATUSES }) @IsOptional() @IsIn(APPROVAL_STATUSES) approvalStatus?: (typeof APPROVAL_STATUSES)[number];
  @ApiPropertyOptional({ description: 'Appended when omitted' }) @IsOptional() @IsInt() @Min(0) position?: number;
}
export class UpdateMilestoneDto extends PartialType(CreateMilestoneDto) {}

export class ListMilestonesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: MILESTONE_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(MILESTONE_STATUSES, { each: true }) status?: (typeof MILESTONE_STATUSES)[number][];
}

export class MilestoneResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) projectId: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ enum: MILESTONE_STATUSES }) status: string;
  @ApiProperty() position: number;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
  @ApiProperty({ nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) amount: string | null;
  @ApiProperty({ enum: APPROVAL_STATUSES }) approvalStatus: string;
  @ApiProperty({ nullable: true, type: String }) approvedAt: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

// ----- Members ---------------------------------------------------------------

export class AddProjectMemberDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() userId: string;
  @ApiPropertyOptional({ example: 'developer' }) @IsOptional() @IsString() @MaxLength(60) role?: string | null;
}
