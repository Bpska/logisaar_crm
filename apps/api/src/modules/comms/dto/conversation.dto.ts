import { ApiProperty, ApiPropertyOptional, PartialType, PickType } from '@nestjs/swagger';
import { CHANNELS, MESSAGE_DIRECTIONS, MESSAGE_STATUSES } from '@logisaar/shared-types';
import type { Channel, MessageDirection, MessageStatus, UserRef } from '@logisaar/shared-types';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

export const CONVERSATION_STATUS_VALUES = ['open', 'pending', 'closed'] as const;
export type ConversationStatusValue = (typeof CONVERSATION_STATUS_VALUES)[number];

export class ListConversationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() assigneeId?: string;
  @ApiPropertyOptional({ enum: CHANNELS, isArray: true }) @IsOptional() @ToArray() @IsIn(CHANNELS, { each: true }) channel?: Channel[];
  @ApiPropertyOptional({ enum: CONVERSATION_STATUS_VALUES, isArray: true }) @IsOptional() @ToArray() @IsIn(CONVERSATION_STATUS_VALUES, { each: true }) status?: ConversationStatusValue[];
  @ApiPropertyOptional({ description: 'Only conversations with unread inbound messages' }) @IsOptional() @ToBoolean() @IsBoolean() unread?: boolean;
  @ApiPropertyOptional({ description: 'Only conversations with no assignee' }) @IsOptional() @ToBoolean() @IsBoolean() unassigned?: boolean;
}

export class AssignConversationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Omit to unassign' }) @IsOptional() @IsUUID() userId?: string;
}

export class AddConversationNoteDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(20_000) body: string;
}

export class CreateConversationDto {
  @ApiProperty({ enum: CHANNELS }) @IsIn(CHANNELS) channel: Channel;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() assigneeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(255) subject?: string;
  @ApiPropertyOptional({ description: 'Email address or E.164 phone' }) @IsOptional() @IsString() @MaxLength(255) participantAddress?: string;
  @ApiPropertyOptional({ description: 'Internal note text. Only for channel `note`; external channels use the send endpoints.' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20_000)
  body?: string;
}

export class UpdateConversationDto extends PartialType(PickType(CreateConversationDto, ['subject', 'assigneeId'] as const)) {
  @ApiPropertyOptional({ enum: CONVERSATION_STATUS_VALUES }) @IsOptional() @IsIn(CONVERSATION_STATUS_VALUES) status?: ConversationStatusValue;
}

export class MessageResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) conversationId: string;
  @ApiProperty({ enum: CHANNELS }) channel: Channel;
  @ApiProperty({ enum: MESSAGE_DIRECTIONS }) direction: MessageDirection;
  @ApiProperty({ enum: MESSAGE_STATUSES }) status: MessageStatus;
  @ApiProperty({ nullable: true, type: String }) fromAddress: string | null;
  @ApiProperty({ nullable: true, type: String }) toAddress: string | null;
  @ApiProperty({ type: [String] }) cc: string[];
  @ApiProperty({ nullable: true, type: String }) subject: string | null;
  @ApiProperty({ nullable: true, type: String }) body: string | null;
  @ApiProperty({ nullable: true, type: String }) bodyHtml: string | null;
  @ApiProperty({ type: 'array', items: { type: 'object' } }) attachments: Record<string, unknown>[];
  @ApiProperty({ nullable: true, type: String }) providerMessageId: string | null;
  @ApiProperty({ nullable: true, type: Object }) author: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) error: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) sentAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) deliveredAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) readAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) failedAt: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class ConversationResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: CHANNELS }) channel: Channel;
  @ApiProperty({ enum: CONVERSATION_STATUS_VALUES }) status: ConversationStatusValue;
  @ApiProperty({ nullable: true, type: String }) subject: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) clientId: string | null;
  @ApiProperty({ nullable: true, type: Object }) client: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) leadId: string | null;
  @ApiProperty({ nullable: true, type: Object }) lead: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) contactId: string | null;
  @ApiProperty({ nullable: true, type: Object }) contact: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) assigneeId: string | null;
  @ApiProperty({ nullable: true, type: Object }) assignee: UserRef | null;
  @ApiProperty({ nullable: true, type: String }) participantAddress: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) lastMessageAt: string | null;
  @ApiProperty({ nullable: true, type: String }) lastMessagePreview: string | null;
  @ApiProperty() unreadCount: number;
  @ApiProperty({ type: [MessageResponseDto], description: 'Most recent 100 messages, oldest first' }) messages: MessageResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}
