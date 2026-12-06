import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import type { TimeEntryDto, TimeEntryTotalsDto, UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

export class CreateTimeEntryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the caller. Logging for others needs users:manage.' }) @IsOptional() @IsUUID() userId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() projectId?: string | null;
  @ApiPropertyOptional({ format: 'uuid', description: 'The project is inferred from the task when omitted' }) @IsOptional() @IsUUID() taskId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) @Type(() => Date) @IsDate() startedAt: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Omit (with no minutes) to start a running timer' }) @IsOptional() @Type(() => Date) @IsDate() endedAt?: Date | null;
  @ApiPropertyOptional({ description: 'Manual duration; endedAt is derived', maximum: 1440 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1440) minutes?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() billable?: boolean;
  @ApiPropertyOptional({ description: 'INR per hour, decimal string' }) @IsOptional() @IsMoney() hourlyRate?: string | null;
}

export class UpdateTimeEntryDto extends PartialType(OmitType(CreateTimeEntryDto, ['userId'] as const)) {}

export class StartTimerDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() projectId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() taskId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() billable?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsMoney() hourlyRate?: string | null;
}

export class ListTimeEntriesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() userId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() taskId?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'startedAt >=' }) @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'startedAt <=' }) @IsOptional() @Type(() => Date) @IsDate() to?: Date;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() billable?: boolean;
  @ApiPropertyOptional({ description: 'Only running timers' }) @IsOptional() @ToBoolean() @IsBoolean() running?: boolean;
  @ApiPropertyOptional({ description: 'Only the caller\'s entries' }) @IsOptional() @ToBoolean() @IsBoolean() mine?: boolean;
}

export class TimeEntryResponseDto implements TimeEntryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty({ nullable: true, type: Object }) user: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) projectId: string | null;
  @ApiProperty({ nullable: true, type: Object }) project: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) taskId: string | null;
  @ApiProperty({ nullable: true, type: Object }) task: { id: string; title: string } | null;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() startedAt: string;
  @ApiProperty({ nullable: true, type: String }) endedAt: string | null;
  @ApiProperty() minutes: number;
  @ApiProperty() running: boolean;
  @ApiProperty() billable: boolean;
  @ApiProperty({ nullable: true, type: String }) hourlyRate: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'minutes/60 x hourlyRate for billable entries' }) amountInr: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class TimeEntryTotalsResponseDto implements TimeEntryTotalsDto {
  @ApiProperty() entryCount: number;
  @ApiProperty() totalMinutes: number;
  @ApiProperty() billableMinutes: number;
  @ApiProperty() billableAmountInr: string;
  @ApiProperty({ type: [Object] }) byUser: { userId: string; user: UserRef | null; minutes: number }[];
  @ApiProperty({ type: [Object] }) byProject: { projectId: string | null; projectName: string | null; minutes: number }[];
}
