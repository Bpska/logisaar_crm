import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import type { UserRef } from '@logisaar/shared-types';
import { ScheduledMessageStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDate, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const SCHEDULED_CHANNELS = ['email', 'whatsapp'] as const;
export const SCHEDULED_STATUSES = Object.values(ScheduledMessageStatus) as ScheduledMessageStatus[];

export class CreateScheduledMessageDto {
  @ApiProperty({ enum: SCHEDULED_CHANNELS }) @IsIn(SCHEDULED_CHANNELS) channel: 'email' | 'whatsapp';
  @ApiPropertyOptional({ description: 'Email address / phone. Defaults to the linked contact, client or lead.' }) @IsOptional() @IsString() @MaxLength(255) toAddress?: string;
  @ApiPropertyOptional({ description: 'Email subject (email only)' }) @IsOptional() @IsString() @MaxLength(255) subject?: string;
  @ApiPropertyOptional({ description: 'Message body: HTML or plain text for email, text for WhatsApp. `{{contact.firstName}}` placeholders are rendered at send time.' }) @IsOptional() @IsString() @MaxLength(100_000) body?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() emailTemplateId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() whatsappTemplateId?: string;
  @ApiPropertyOptional({ type: Object }) @IsOptional() @IsObject() templateVariables?: Record<string, unknown>;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiProperty({ type: String, format: 'date-time' }) @Type(() => Date) @IsDate() scheduledFor: Date;
}

/** Only pending messages can be edited; the channel is fixed. */
export class UpdateScheduledMessageDto extends PartialType(OmitType(CreateScheduledMessageDto, ['channel'] as const)) {}

export class ListScheduledMessagesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: SCHEDULED_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(SCHEDULED_STATUSES, { each: true }) status?: ScheduledMessageStatus[];
  @ApiPropertyOptional({ enum: SCHEDULED_CHANNELS, isArray: true }) @IsOptional() @ToArray() @IsIn(SCHEDULED_CHANNELS, { each: true }) channel?: ('email' | 'whatsapp')[];
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() scheduledFrom?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @IsOptional() @Type(() => Date) @IsDate() scheduledTo?: Date;
}

export class ScheduledMessageResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: SCHEDULED_CHANNELS }) channel: string;
  @ApiProperty({ enum: SCHEDULED_STATUSES }) status: ScheduledMessageStatus;
  @ApiProperty() toAddress: string;
  @ApiProperty({ nullable: true }) subject: string | null;
  @ApiProperty({ nullable: true }) body: string | null;
  @ApiProperty({ nullable: true }) emailTemplateId: string | null;
  @ApiProperty({ nullable: true }) whatsappTemplateId: string | null;
  @ApiProperty({ type: Object }) templateVariables: Record<string, unknown>;
  @ApiProperty({ nullable: true }) clientId: string | null;
  @ApiProperty({ nullable: true }) leadId: string | null;
  @ApiProperty({ nullable: true }) contactId: string | null;
  @ApiProperty({ nullable: true }) conversationId: string | null;
  @ApiProperty({ nullable: true, description: 'The message created once sent' }) messageId: string | null;
  @ApiProperty() scheduledFor: string;
  @ApiProperty({ nullable: true }) sentAt: string | null;
  @ApiProperty() attempts: number;
  @ApiProperty({ nullable: true }) error: string | null;
  @ApiProperty({ nullable: true, type: Object }) createdBy: UserRef | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
