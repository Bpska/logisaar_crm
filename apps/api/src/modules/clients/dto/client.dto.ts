import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CLIENT_BULK_ACTIONS, CLIENT_STATUSES, ONBOARDING_STAGES } from '@logisaar/shared-types';
import type {
  ActivityLogEntryDto,
  ClientBulkAction,
  ClientBulkActionResultDto,
  ClientDto,
  ClientMergeResultDto,
  ClientMessageSummary,
  ClientOverviewDto,
  ClientProjectProgress,
  ClientStatus,
  CompanyRef,
  OnboardingStage,
  UserRef,
} from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsDate,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export class CreateClientDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() companyId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() accountManagerId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) industry?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) phone?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUrl({ require_protocol: true }) website?: string | null;
  @ApiPropertyOptional({ enum: CLIENT_STATUSES }) @IsOptional() @IsIn(CLIENT_STATUSES) status?: ClientStatus;
  @ApiPropertyOptional({ enum: ONBOARDING_STAGES }) @IsOptional() @IsIn(ONBOARDING_STAGES) onboardingStage?: OnboardingStage;
  @ApiPropertyOptional({ minimum: 0, maximum: 100 }) @IsOptional() @IsInt() @Min(0) @Max(100) healthScore?: number;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() contractStart?: Date | null;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() contractEnd?: Date | null;
  @ApiPropertyOptional({ example: '21AABCC4321D1Z2' }) @IsOptional() @Matches(GSTIN, { message: 'gstin is invalid' }) gstin?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/, { message: 'pan is invalid' }) pan?: string | null;
  @ApiPropertyOptional({ example: '21' }) @IsOptional() @Matches(/^\d{2}$/) stateCode?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) placeOfSupply?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) billingAddress?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) city?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) state?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) country?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{6}$/) pincode?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() portalEnabled?: boolean;
}

export class UpdateClientDto extends PartialType(CreateClientDto) {}

export class ListClientsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: CLIENT_STATUSES, isArray: true })
  @IsOptional()
  @ToArray()
  @IsIn(CLIENT_STATUSES, { each: true })
  status?: ClientStatus[];

  @ApiPropertyOptional({ enum: ONBOARDING_STAGES, isArray: true })
  @IsOptional()
  @ToArray()
  @IsIn(ONBOARDING_STAGES, { each: true })
  onboardingStage?: OnboardingStage[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @EmptyToUndefined()
  @IsUUID()
  accountManagerId?: string;

  @ApiPropertyOptional({ description: 'Case-insensitive contains' })
  @IsOptional()
  @EmptyToUndefined()
  @IsString()
  @MaxLength(120)
  industry?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only clients tagged with this tag' })
  @IsOptional()
  @EmptyToUndefined()
  @IsUUID()
  tagId?: string;
}

export class ClientResponseDto implements ClientDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty({ nullable: true, type: String }) companyId: string | null;
  @ApiProperty({ nullable: true, type: Object }) company: CompanyRef | null;
  @ApiProperty({ nullable: true, type: String }) accountManagerId: string | null;
  @ApiProperty({ nullable: true, type: Object }) accountManager: UserRef | null;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) industry: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) website: string | null;
  @ApiProperty({ enum: CLIENT_STATUSES }) status: ClientStatus;
  @ApiProperty({ enum: ONBOARDING_STAGES }) onboardingStage: OnboardingStage;
  @ApiProperty() healthScore: number;
  @ApiProperty({ nullable: true, type: String }) contractStart: string | null;
  @ApiProperty({ nullable: true, type: String }) contractEnd: string | null;
  @ApiProperty({ nullable: true, type: String }) gstin: string | null;
  @ApiProperty({ nullable: true, type: String }) pan: string | null;
  @ApiProperty({ nullable: true, type: String }) stateCode: string | null;
  @ApiProperty({ nullable: true, type: String }) placeOfSupply: string | null;
  @ApiProperty({ nullable: true, type: String }) billingAddress: string | null;
  @ApiProperty({ nullable: true, type: String }) city: string | null;
  @ApiProperty({ nullable: true, type: String }) state: string | null;
  @ApiProperty() country: string;
  @ApiProperty({ nullable: true, type: String }) pincode: string | null;
  @ApiProperty() portalEnabled: boolean;
  @ApiProperty({ nullable: true, type: String }) churnedAt: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class ClientOverviewResponseDto implements ClientOverviewDto {
  @ApiProperty({ type: ClientResponseDto }) client: ClientResponseDto;
  @ApiProperty() healthScore: number;
  @ApiProperty({ type: Object }) onboarding: ClientOverviewDto['onboarding'];
  @ApiProperty({ type: Object, isArray: true }) projects: ClientProjectProgress[];
  @ApiProperty() openTasks: number;
  @ApiProperty({ description: 'INR decimal string' }) outstandingBalance: string;
  @ApiProperty() totalInvoiced: string;
  @ApiProperty() totalPaid: string;
  @ApiProperty({ type: Object, isArray: true }) latestMessages: ClientMessageSummary[];
  @ApiProperty({ nullable: true, type: String }) lastContactAt: string | null;
}

export class ListActivityQueryDto extends ListQueryDto {}

export class ActivityLogEntryResponseDto implements ActivityLogEntryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) actorId: string | null;
  @ApiProperty({ nullable: true, type: Object }) actor: UserRef | null;
  @ApiProperty() entityType: string;
  @ApiProperty({ format: 'uuid' }) entityId: string;
  @ApiProperty() action: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ type: Object }) metadata: Record<string, unknown>;
  @ApiProperty() createdAt: string;
}

export class ClientBulkActionDto {
  @ApiProperty({ type: [String], format: 'uuid' })
  @IsUUID('4', { each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  ids: string[];

  @ApiProperty({ enum: CLIENT_BULK_ACTIONS })
  @IsIn(CLIENT_BULK_ACTIONS)
  action: ClientBulkAction;

  @ApiPropertyOptional({
    description: '{ accountManagerId } for "assign", { tagId } for "tag". Unused for "archive".',
    type: Object,
  })
  @IsOptional()
  @IsObject()
  payload?: { accountManagerId?: string; tagId?: string };
}

export class ClientBulkActionResponseDto implements ClientBulkActionResultDto {
  @ApiProperty({ enum: CLIENT_BULK_ACTIONS }) action: ClientBulkAction;
  @ApiProperty() requested: number;
  @ApiProperty() succeeded: number;
  @ApiProperty({ type: Object, isArray: true }) failed: { id: string; message: string }[];
}

export class MergeClientDto {
  @ApiProperty({ format: 'uuid', description: 'The duplicate client whose data moves into this one, then is soft-deleted' })
  @IsUUID()
  sourceClientId: string;
}

export class ClientMergeResponseDto implements ClientMergeResultDto {
  @ApiProperty({ format: 'uuid' }) targetClientId: string;
  @ApiProperty({ format: 'uuid' }) sourceClientId: string;
  @ApiProperty() movedProjects: number;
  @ApiProperty() movedInvoices: number;
  @ApiProperty() movedContacts: number;
  @ApiProperty() movedConversations: number;
}

export class ClientHealthResponseDto {
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty() healthScore: number;
}
