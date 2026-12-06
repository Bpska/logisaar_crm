import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import type { UserRef } from '@logisaar/shared-types';
import { CampaignRecipientStatus, CampaignStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';
import { AUDIENCE_ENTITIES } from '../lib/audience';
import type { AudienceEntity } from '../lib/audience';

export const CAMPAIGN_CHANNELS = ['email', 'whatsapp'] as const;
export const CAMPAIGN_STATUSES = Object.values(CampaignStatus) as CampaignStatus[];
export const RECIPIENT_STATUSES = Object.values(CampaignRecipientStatus) as CampaignRecipientStatus[];

export class AudienceFilterDto {
  @ApiProperty({ enum: AUDIENCE_ENTITIES }) @IsIn(AUDIENCE_ENTITIES) entity: AudienceEntity;
  @ApiPropertyOptional({ type: [String], description: 'Lead or client statuses' }) @IsOptional() @IsArray() @IsString({ each: true }) status?: string[];
  @ApiPropertyOptional({ type: [String], description: 'Lead sources' }) @IsOptional() @IsArray() @IsString({ each: true }) source?: string[];
  @ApiPropertyOptional({ type: [String], description: 'Matches leads interested in ANY of these services' }) @IsOptional() @IsArray() @IsString({ each: true }) serviceInterest?: string[];
  @ApiPropertyOptional({ format: 'uuid', description: 'Lead owner' }) @IsOptional() @IsUUID() ownerId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Contacts of this client' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ minimum: 0, maximum: 100 }) @IsOptional() @IsInt() @Min(0) @Max(100) scoreMin?: number;
  @ApiPropertyOptional({ type: [String], description: 'Records carrying ANY of these tags' }) @IsOptional() @IsArray() @IsUUID('4', { each: true }) tagIds?: string[];
}

export class CreateCampaignDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiProperty({ enum: CAMPAIGN_CHANNELS }) @IsIn(CAMPAIGN_CHANNELS) channel: 'email' | 'whatsapp';
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() emailTemplateId?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Must be an approved template' }) @IsOptional() @IsUUID() whatsappTemplateId?: string;
  @ApiProperty({ type: AudienceFilterDto }) @ValidateNested() @Type(() => AudienceFilterDto) audienceFilter: AudienceFilterDto;
}

export class UpdateCampaignDto extends PartialType(CreateCampaignDto) {}

export class ScheduleCampaignDto {
  @ApiProperty({ type: String, format: 'date-time', description: 'Must be in the future' }) @Type(() => Date) @IsDate() scheduledAt: Date;
}

export class ListCampaignsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: CAMPAIGN_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(CAMPAIGN_STATUSES, { each: true }) status?: CampaignStatus[];
  @ApiPropertyOptional({ enum: CAMPAIGN_CHANNELS, isArray: true }) @IsOptional() @ToArray() @IsIn(CAMPAIGN_CHANNELS, { each: true }) channel?: ('email' | 'whatsapp')[];
}

export class ListCampaignRecipientsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: RECIPIENT_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(RECIPIENT_STATUSES, { each: true }) status?: CampaignRecipientStatus[];
}

export class CampaignResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true }) description: string | null;
  @ApiProperty({ enum: CAMPAIGN_CHANNELS }) channel: string;
  @ApiProperty({ enum: CAMPAIGN_STATUSES }) status: CampaignStatus;
  @ApiProperty({ nullable: true }) emailTemplateId: string | null;
  @ApiProperty({ nullable: true }) whatsappTemplateId: string | null;
  @ApiProperty({ type: Object }) audienceFilter: Record<string, unknown>;
  @ApiProperty({ nullable: true }) scheduledAt: string | null;
  @ApiProperty({ nullable: true }) startedAt: string | null;
  @ApiProperty({ nullable: true }) completedAt: string | null;
  @ApiProperty() totalRecipients: number;
  @ApiProperty() sentCount: number;
  @ApiProperty() deliveredCount: number;
  @ApiProperty() readCount: number;
  @ApiProperty() failedCount: number;
  @ApiProperty({ nullable: true, type: Object }) createdBy: UserRef | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class CampaignRecipientResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() campaignId: string;
  @ApiProperty({ nullable: true }) leadId: string | null;
  @ApiProperty({ nullable: true }) contactId: string | null;
  @ApiProperty({ nullable: true }) clientId: string | null;
  @ApiProperty({ nullable: true }) messageId: string | null;
  @ApiProperty({ nullable: true }) name: string | null;
  @ApiProperty() address: string;
  @ApiProperty({ enum: RECIPIENT_STATUSES }) status: CampaignRecipientStatus;
  @ApiProperty({ nullable: true }) sentAt: string | null;
  @ApiProperty({ nullable: true }) deliveredAt: string | null;
  @ApiProperty({ nullable: true }) readAt: string | null;
  @ApiProperty({ nullable: true }) error: string | null;
}

export class BuildRecipientsResultDto {
  @ApiProperty() total: number;
  @ApiProperty() added: number;
  @ApiProperty() removed: number;
}
