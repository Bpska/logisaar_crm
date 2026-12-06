import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsArray, IsEmail, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Min, MinLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

export const EMAIL_SEQUENCE_STATUSES = ['active', 'paused', 'archived'] as const;
export type EmailSequenceStatusValue = (typeof EMAIL_SEQUENCE_STATUSES)[number];
export const EMAIL_SEQUENCE_ENROLLMENT_STATUSES = ['active', 'completed', 'stopped'] as const;
export type EmailSequenceEnrollmentStatusValue = (typeof EMAIL_SEQUENCE_ENROLLMENT_STATUSES)[number];

export class CreateEmailSequenceDto {
  @ApiProperty() @IsString() @MinLength(1) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() description?: string;
}

export class UpdateEmailSequenceDto extends PartialType(CreateEmailSequenceDto) {
  @ApiPropertyOptional({ enum: EMAIL_SEQUENCE_STATUSES }) @IsOptional() @IsIn(EMAIL_SEQUENCE_STATUSES) status?: EmailSequenceStatusValue;
}

export class SequenceStepDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) order: number;
  @ApiProperty({ minimum: 0, description: 'Hours after enrollment (step 1) or after the previous step (step 2+)' }) @IsInt() @Min(0) delayHours: number;
  @ApiProperty({ format: 'uuid' }) @IsUUID() emailTemplateId: string;
  @ApiPropertyOptional({ description: 'e.g. { stopIfReplied: true }' }) @IsOptional() @IsObject() condition?: Record<string, unknown>;
}

export class ReplaceSequenceStepsDto {
  @ApiProperty({ type: [SequenceStepDto] }) @IsArray() @ValidateNested({ each: true }) @Type(() => SequenceStepDto) steps: SequenceStepDto[];
}

export class EnrollInSequenceDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ description: 'Overrides the linked record\'s email when given' }) @IsOptional() @IsEmail() email?: string;
}

export class ListEmailSequencesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: EMAIL_SEQUENCE_STATUSES }) @IsOptional() @EmptyToUndefined() @IsIn(EMAIL_SEQUENCE_STATUSES) status?: EmailSequenceStatusValue;
}

export class EmailSequenceStepResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() order: number;
  @ApiProperty() delayHours: number;
  @ApiProperty({ format: 'uuid' }) emailTemplateId: string;
  @ApiProperty({ type: Object }) condition: Record<string, unknown>;
}

export class EmailSequenceResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ enum: EMAIL_SEQUENCE_STATUSES }) status: EmailSequenceStatusValue;
  @ApiProperty({ type: [EmailSequenceStepResponseDto] }) steps: EmailSequenceStepResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class EmailSequenceEnrollmentResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) sequenceId: string;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: String }) contactId: string | null;
  @ApiProperty({ nullable: true, type: String }) leadId: string | null;
  @ApiProperty() email: string;
  @ApiProperty({ enum: EMAIL_SEQUENCE_ENROLLMENT_STATUSES }) status: EmailSequenceEnrollmentStatusValue;
  @ApiProperty() currentStep: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) nextSendAt: string | null;
  @ApiProperty({ nullable: true, type: String }) stoppedReason: string | null;
  @ApiProperty({ format: 'date-time' }) enrolledAt: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) completedAt: string | null;
}
