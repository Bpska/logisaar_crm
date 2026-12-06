import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ONBOARDING_ITEM_STATUSES, ONBOARDING_STAGES } from '@logisaar/shared-types';
import type {
  OnboardingChecklistDto,
  OnboardingItemDto,
  OnboardingItemStatus,
  OnboardingPublicLinkDto,
  OnboardingStage,
  OnboardingTemplateDto,
  OnboardingTemplateItemDto,
} from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

// ----- Templates ---------------------------------------------------------------

export class OnboardingTemplateItemInputDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isRequired?: boolean;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() requiresClientInput?: boolean;
  @ApiPropertyOptional({ default: 0, description: 'Due this many days after the checklist starts' }) @IsOptional() @IsInt() @Min(0) @Max(365) dueOffsetDays?: number;
}

export class CreateOnboardingTemplateDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() serviceId?: string | null;
  @ApiPropertyOptional({ description: 'Used when a checklist is created without a templateId (only one default per org)' }) @IsOptional() @IsBoolean() isDefault?: boolean;
  @ApiProperty({ type: [OnboardingTemplateItemInputDto], description: 'Order = position' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OnboardingTemplateItemInputDto)
  items: OnboardingTemplateItemInputDto[];
}

/** `items`, when sent, replaces all template items. */
export class UpdateOnboardingTemplateDto extends PartialType(CreateOnboardingTemplateDto) {}

export class ListOnboardingTemplatesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() serviceId?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isDefault?: boolean;
}

export class OnboardingTemplateItemResponseDto implements OnboardingTemplateItemDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() position: number;
  @ApiProperty() isRequired: boolean;
  @ApiProperty() requiresClientInput: boolean;
  @ApiProperty() dueOffsetDays: number;
}

export class OnboardingTemplateResponseDto implements OnboardingTemplateDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty() isDefault: boolean;
  @ApiProperty({ type: [OnboardingTemplateItemResponseDto] }) items: OnboardingTemplateItemResponseDto[];
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

// ----- Checklists --------------------------------------------------------------

export class CreateChecklistDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientId: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Defaults to the organization\'s default template' }) @IsOptional() @IsUUID() templateId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() projectId?: string | null;
  @ApiPropertyOptional({ description: 'Defaults to "<client> — Onboarding"' }) @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
}

export class UpdateOnboardingItemDto {
  @ApiProperty({ enum: ONBOARDING_ITEM_STATUSES }) @IsIn(ONBOARDING_ITEM_STATUSES) status: OnboardingItemStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) notes?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() assigneeId?: string | null;
}

export class OnboardingItemResponseDto implements OnboardingItemDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ enum: ONBOARDING_ITEM_STATUSES }) status: OnboardingItemStatus;
  @ApiProperty() position: number;
  @ApiProperty() isRequired: boolean;
  @ApiProperty() requiresClientInput: boolean;
  @ApiProperty({ nullable: true, type: String }) assigneeId: string | null;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
  @ApiProperty({ nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
}

export class OnboardingChecklistResponseDto implements OnboardingChecklistDto {
  @ApiProperty({ description: 'Empty string when the client has no checklist yet (items is then empty)' }) id: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ nullable: true, type: String }) projectId: string | null;
  @ApiProperty({ nullable: true, type: String }) templateId: string | null;
  @ApiProperty() name: string;
  @ApiProperty({ enum: ONBOARDING_STAGES }) stage: OnboardingStage;
  @ApiProperty({ minimum: 0, maximum: 100 }) progressPercent: number;
  @ApiProperty({ nullable: true, type: String }) startedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) completedAt: string | null;
  @ApiProperty({ type: [OnboardingItemResponseDto] }) items: OnboardingItemResponseDto[];
}

// ----- Public links (no-login client submission) --------------------------

export class CreatePublicLinkDto {
  @ApiPropertyOptional({ default: 7, minimum: 1, maximum: 60, description: 'Link validity window in days' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  expiresInDays?: number;
}

export class OnboardingPublicLinkResponseDto implements OnboardingPublicLinkDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ format: 'uuid' }) checklistId: string;
  @ApiProperty() token: string;
  @ApiProperty({ description: 'Full URL to hand the client' }) url: string;
  @ApiProperty() expiresAt: string;
  @ApiProperty({ nullable: true, type: String }) usedAt: string | null;
}

/** What an unauthenticated client sees: no internal notes/assignees. */
export class PublicOnboardingItemDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ enum: ONBOARDING_ITEM_STATUSES }) status: OnboardingItemStatus;
  @ApiProperty() isRequired: boolean;
  @ApiProperty() requiresClientInput: boolean;
  @ApiProperty({ nullable: true, type: String }) dueDate: string | null;
}

export class PublicOnboardingChecklistDto {
  @ApiProperty() clientName: string;
  @ApiProperty({ enum: ONBOARDING_STAGES }) stage: OnboardingStage;
  @ApiProperty({ minimum: 0, maximum: 100 }) progressPercent: number;
  @ApiProperty({ type: [PublicOnboardingItemDto] }) items: PublicOnboardingItemDto[];
  @ApiProperty() expiresAt: string;
}

export class PublicOnboardingSubmitDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Item ids the client is marking complete' })
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  completedItemIds: string[];

  @ApiPropertyOptional({ type: Object, description: 'Optional free-text answers keyed by item id' })
  @IsOptional()
  @IsObject()
  notes?: Record<string, string>;
}
