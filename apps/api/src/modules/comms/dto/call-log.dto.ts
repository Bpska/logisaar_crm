import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { MESSAGE_DIRECTIONS } from '@logisaar/shared-types';
import type { MessageDirection, UserRef } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsDate, IsIn, IsInt, IsOptional, IsString, IsUrl, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const CALL_OUTCOMES = ['connected', 'no_answer', 'busy', 'voicemail', 'wrong_number', 'callback_requested'] as const;
export type CallOutcomeValue = (typeof CALL_OUTCOMES)[number];

export class CreateCallLogDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() conversationId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the caller' }) @IsOptional() @IsUUID() userId?: string;
  @ApiProperty({ enum: MESSAGE_DIRECTIONS }) @IsIn(MESSAGE_DIRECTIONS) direction: MessageDirection;
  @ApiProperty() @IsString() @MaxLength(32) phoneNumber: string;
  @ApiPropertyOptional({ enum: CALL_OUTCOMES }) @IsOptional() @IsIn(CALL_OUTCOMES) outcome?: CallOutcomeValue;
  @ApiPropertyOptional({ description: 'Defaults to now' }) @IsOptional() @Type(() => Date) @IsDate() startedAt?: Date;
  @ApiPropertyOptional({ minimum: 0 }) @IsOptional() @IsInt() @Min(0) @Max(86_400) durationSeconds?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl() recordingUrl?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() followUpAt?: Date;
}

export class UpdateCallLogDto extends PartialType(CreateCallLogDto) {}

export class ListCallLogsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() userId?: string;
  @ApiPropertyOptional({ enum: MESSAGE_DIRECTIONS }) @IsOptional() @EmptyToUndefined() @IsIn(MESSAGE_DIRECTIONS) direction?: MessageDirection;
  @ApiPropertyOptional({ enum: CALL_OUTCOMES, isArray: true }) @IsOptional() @ToArray() @IsIn(CALL_OUTCOMES, { each: true }) outcome?: CallOutcomeValue[];
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() to?: Date;
}

export class CallLogResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: String }) leadId: string | null;
  @ApiProperty({ nullable: true, type: String }) contactId: string | null;
  @ApiProperty({ nullable: true, type: String }) conversationId: string | null;
  @ApiProperty({ nullable: true, type: String }) userId: string | null;
  @ApiProperty({ nullable: true, type: Object }) user: UserRef | null;
  @ApiProperty({ enum: MESSAGE_DIRECTIONS }) direction: MessageDirection;
  @ApiProperty() phoneNumber: string;
  @ApiProperty({ enum: CALL_OUTCOMES, nullable: true }) outcome: CallOutcomeValue | null;
  @ApiProperty({ format: 'date-time' }) startedAt: string;
  @ApiProperty() durationSeconds: number;
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ nullable: true, type: String }) recordingUrl: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) followUpAt: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}
