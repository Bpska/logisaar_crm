import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsIn, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const INTEGRATION_PROVIDERS = ['smtp', 'resend', 'whatsapp_cloud', 'razorpay', 's3', 'google_analytics', 'google_search_console', 'google_ads', 'meta_ads', 'slack', 'website_form', 'meta_leadgen', 'google_leadgen', 'gmail', 'outlook', 'other'] as const;
export type IntegrationProviderValue = (typeof INTEGRATION_PROVIDERS)[number];
export const INTEGRATION_STATUSES = ['connected', 'disconnected', 'error'] as const;
export type IntegrationStatusValue = (typeof INTEGRATION_STATUSES)[number];

export class CreateIntegrationDto {
  @ApiProperty({ enum: INTEGRATION_PROVIDERS }) @IsIn(INTEGRATION_PROVIDERS) provider: IntegrationProviderValue;
  @ApiPropertyOptional({ default: 'default' }) @IsOptional() @IsString() @MinLength(1) @MaxLength(100) name?: string;
  @ApiProperty({ description: 'Provider secrets (write-only; stored AES-256-GCM encrypted, never returned)', example: { accessToken: '...' } })
  @IsObject()
  credentials: Record<string, unknown>;
  @ApiPropertyOptional({ description: 'Non-secret settings, e.g. { wabaId, fromEmail }' }) @IsOptional() @IsObject() config?: Record<string, unknown>;
  @ApiPropertyOptional({ description: 'Provider account id used to route webhooks (e.g. WhatsApp phone_number_id)' }) @IsOptional() @IsString() @MaxLength(200) externalAccountId?: string;
  @ApiPropertyOptional({ enum: INTEGRATION_STATUSES, default: 'connected' }) @IsOptional() @IsIn(INTEGRATION_STATUSES) status?: IntegrationStatusValue;
}

export class UpdateIntegrationDto extends PartialType(OmitType(CreateIntegrationDto, ['provider'] as const)) {}

export class ListIntegrationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: INTEGRATION_PROVIDERS, isArray: true }) @IsOptional() @ToArray() @IsIn(INTEGRATION_PROVIDERS, { each: true }) provider?: IntegrationProviderValue[];
  @ApiPropertyOptional({ enum: INTEGRATION_STATUSES }) @IsOptional() @EmptyToUndefined() @IsIn(INTEGRATION_STATUSES) status?: IntegrationStatusValue;
}

export class IntegrationResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: INTEGRATION_PROVIDERS }) provider: IntegrationProviderValue;
  @ApiProperty() name: string;
  @ApiProperty({ enum: INTEGRATION_STATUSES }) status: IntegrationStatusValue;
  @ApiProperty({ type: Object }) config: Record<string, unknown>;
  @ApiProperty({ nullable: true, type: String }) externalAccountId: string | null;
  @ApiProperty({ description: 'Always true: credentials exist but are never returned' }) hasCredentials: boolean;
  @ApiProperty({ type: [String], description: 'Names of stored credential fields (values are never exposed)' }) credentialKeys: string[];
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) lastSyncedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) lastError: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}
