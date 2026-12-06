import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { TEMPLATE_APPROVAL_STATUSES } from '@logisaar/shared-types';
import type { TemplateApprovalStatus } from '@logisaar/shared-types';
import { IsArray, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const WHATSAPP_CATEGORIES = ['marketing', 'utility', 'authentication'] as const;
export type WhatsappCategoryValue = (typeof WHATSAPP_CATEGORIES)[number];

export class CreateWhatsappTemplateDto {
  @ApiProperty({ example: 'invoice_payment_reminder', description: 'Meta template name: lowercase letters, digits, underscores' })
  @IsString()
  @Matches(/^[a-z0-9_]{1,512}$/, { message: 'name must be lowercase letters, digits and underscores' })
  name: string;
  @ApiPropertyOptional({ default: 'en' }) @IsOptional() @IsString() @MaxLength(10) language?: string;
  @ApiProperty({ enum: WHATSAPP_CATEGORIES }) @IsIn(WHATSAPP_CATEGORIES) category: WhatsappCategoryValue;
  @ApiProperty({ example: 'Hi {{1}}, your invoice {{2}} is due on {{3}}.' }) @IsString() @MinLength(1) @MaxLength(1024) bodyText: string;
  @ApiPropertyOptional({ type: 'array', items: { type: 'object' }, description: 'Meta components payload (header/body/footer/buttons)' }) @IsOptional() @IsArray() components?: Record<string, unknown>[];
  @ApiPropertyOptional({ type: [String], description: 'Context path for each positional placeholder, e.g. ["contact.firstName","invoice.number"]' })
  @IsOptional()
  @IsString({ each: true })
  variables?: string[];
}

export class UpdateWhatsappTemplateDto extends PartialType(OmitType(CreateWhatsappTemplateDto, ['name', 'language'] as const)) {}

export class ListWhatsappTemplatesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: TEMPLATE_APPROVAL_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(TEMPLATE_APPROVAL_STATUSES, { each: true }) approvalStatus?: TemplateApprovalStatus[];
  @ApiPropertyOptional({ enum: WHATSAPP_CATEGORIES }) @IsOptional() @EmptyToUndefined() @IsIn(WHATSAPP_CATEGORIES) category?: WhatsappCategoryValue;
  @ApiPropertyOptional() @IsOptional() @EmptyToUndefined() @IsString() language?: string;
}

export class WhatsappTemplateResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() language: string;
  @ApiProperty({ enum: WHATSAPP_CATEGORIES }) category: WhatsappCategoryValue;
  @ApiProperty() bodyText: string;
  @ApiProperty({ nullable: true, type: String, description: 'Same as bodyText (compat with the web Template type)' }) bodyHtml: string | null;
  @ApiProperty({ type: 'array', items: { type: 'object' } }) components: Record<string, unknown>[];
  @ApiProperty({ type: [String] }) variables: string[];
  @ApiProperty({ enum: TEMPLATE_APPROVAL_STATUSES }) approvalStatus: TemplateApprovalStatus;
  @ApiProperty({ nullable: true, type: String }) providerTemplateId: string | null;
  @ApiProperty({ nullable: true, type: String }) rejectionReason: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) submittedAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) approvedAt: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class WhatsappTemplateSyncResultDto {
  @ApiProperty() created: number;
  @ApiProperty() updated: number;
  @ApiProperty() total: number;
}

export class SendWhatsappDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiProperty({ description: 'Recipient phone (E.164 or 10-digit Indian number)' }) @IsString() @MinLength(8) @MaxLength(20) to: string;
  @ApiPropertyOptional({ description: 'Approved template name (alternative to text)' }) @IsOptional() @IsString() templateName?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() templateId?: string;
  @ApiPropertyOptional({ default: 'en' }) @IsOptional() @IsString() language?: string;
  @ApiPropertyOptional({ description: 'Template variables: object keyed by position ("1") or by variable name, or an ordered array' }) @IsOptional() variables?: Record<string, unknown> | unknown[];
  @ApiPropertyOptional({ description: 'Free-form text (only deliverable inside the 24h customer-service window)' }) @IsOptional() @IsString() @MaxLength(4096) text?: string;
}
