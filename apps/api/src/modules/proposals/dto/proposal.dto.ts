import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { BILLING_TYPES } from '@logisaar/shared-types';
import type { BillingType, ProposalAcceptResult, PublicProposal, PublicProposalItem, UserRef } from '@logisaar/shared-types';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

export const PROPOSAL_STATUSES = ['draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired'] as const;
export type ProposalStatusValue = (typeof PROPOSAL_STATUSES)[number];

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/**
 * One line. With `servicePackageId`, description / unitPrice / quantity / taxRate / unit /
 * hsnSac / serviceId / billingType default to the package and any value sent here overrides it.
 */
export class ProposalItemInputDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Catalogue package to build the line from' }) @IsOptional() @IsUUID() servicePackageId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() serviceId?: string | null;
  @ApiPropertyOptional({ description: 'Required unless servicePackageId is set' })
  @ValidateIf((o: ProposalItemInputDto) => !o.servicePackageId || o.description !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string;
  @ApiPropertyOptional({ enum: BILLING_TYPES }) @IsOptional() @IsIn(BILLING_TYPES) billingType?: BillingType;
  @ApiPropertyOptional({ default: 1, minimum: 0.01 }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99_999_999) quantity?: number;
  @ApiPropertyOptional({ description: 'INR decimal string. Required unless servicePackageId is set' })
  @ValidateIf((o: ProposalItemInputDto) => !o.servicePackageId || o.unitPrice !== undefined)
  @IsMoney()
  unitPrice?: string;
  @ApiPropertyOptional({ description: 'Absolute INR discount on the line' }) @IsOptional() @IsMoney() discount?: string;
  @ApiPropertyOptional({ default: 18, description: 'GST percent' }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) taxRate?: number;
  @ApiPropertyOptional({ example: 'month' }) @IsOptional() @IsString() @MaxLength(40) unit?: string | null;
  @ApiPropertyOptional({ example: '998314' }) @IsOptional() @IsString() @MaxLength(20) hsnSac?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) position?: number;
}
export class UpdateProposalItemDto extends PartialType(ProposalItemInputDto) {}

export class CreateProposalDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() dealId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string | null;
  @ApiPropertyOptional({ default: 'INR' }) @IsOptional() @IsString() @Length(3, 3) currency?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() validUntil?: Date | null;
  @ApiPropertyOptional({ description: 'Place-of-supply override: 2-digit GST state code ("29") or label ("29-Karnataka"). Defaults to the client.' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{2}(\b|-|\s|$)/, { message: 'must start with a 2-digit GST state code' })
  @MaxLength(60)
  placeOfSupply?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10_000) introduction?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10_000) terms?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10_000) notes?: string | null;
  @ApiPropertyOptional({ type: [ProposalItemInputDto] }) @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ProposalItemInputDto) items?: ProposalItemInputDto[];
}

/** `items`, when present, REPLACES all line items. */
export class UpdateProposalDto extends PartialType(CreateProposalDto) {}

/** Package line for POST /proposals/build: everything but the package id is an override. */
export class BuildPackageLineDto extends OmitType(ProposalItemInputDto, ['servicePackageId', 'position'] as const) {
  @ApiProperty({ format: 'uuid' }) @IsUUID() servicePackageId: string;
}

export class BuildProposalDto extends OmitType(CreateProposalDto, ['items'] as const) {
  @ApiProperty({ type: [BuildPackageLineDto], description: 'One or more catalogue packages (with optional qty / price / tax overrides)' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => BuildPackageLineDto)
  packages: BuildPackageLineDto[];
  @ApiPropertyOptional({ type: [ProposalItemInputDto], description: 'Extra custom lines appended after the packages' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProposalItemInputDto)
  customItems?: ProposalItemInputDto[];
}

export class UpdateProposalStatusDto {
  @ApiProperty({ enum: PROPOSAL_STATUSES }) @IsIn(PROPOSAL_STATUSES) status: ProposalStatusValue;
}

export class ListProposalsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: PROPOSAL_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(PROPOSAL_STATUSES, { each: true }) status?: ProposalStatusValue[];
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() dealId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() leadId?: string;
}

// ----- Public (no-login) share link ---------------------------------------------

export class AcceptProposalDto {
  @ApiProperty({ description: 'Typed full name: the e-signature' }) @trim() @IsString() @MinLength(2) @MaxLength(120) name: string;
  @ApiProperty() @trim() @IsEmail() @MaxLength(200) email: string;
}

export class RejectProposalDto {
  @ApiPropertyOptional({ description: 'Requested changes / reason' }) @IsOptional() @trim() @IsString() @MaxLength(2000) reason?: string;
}

// ----- Responses -------------------------------------------------------------------

export class ProposalItemResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) proposalId: string;
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty({ nullable: true, type: String }) servicePackageId: string | null;
  @ApiProperty() description: string;
  @ApiProperty({ enum: BILLING_TYPES }) billingType: BillingType;
  @ApiProperty() quantity: string;
  @ApiProperty({ nullable: true, type: String }) unit: string | null;
  @ApiProperty({ nullable: true, type: String }) hsnSac: string | null;
  @ApiProperty() unitPrice: string;
  @ApiProperty() discount: string;
  @ApiProperty() taxRate: string;
  @ApiProperty({ description: 'Pre-tax line total: quantity x unitPrice - discount' }) amount: string;
  @ApiProperty() position: number;
}

export class ProposalResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty({ example: 'PRO-2026-0001' }) number: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: PROPOSAL_STATUSES }) status: ProposalStatusValue;
  @ApiProperty({ nullable: true, type: String }) dealId: string | null;
  @ApiProperty({ nullable: true, type: Object }) deal: { id: string; title: string } | null;
  @ApiProperty({ nullable: true, type: String }) leadId: string | null;
  @ApiProperty({ nullable: true, type: Object }) lead: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: Object }) client: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: Object }) createdBy: UserRef | null;
  @ApiProperty() currency: string;
  @ApiProperty() subtotal: string;
  @ApiProperty() discountTotal: string;
  @ApiProperty() cgstTotal: string;
  @ApiProperty() sgstTotal: string;
  @ApiProperty() igstTotal: string;
  @ApiProperty() taxTotal: string;
  @ApiProperty() total: string;
  @ApiProperty({ nullable: true, type: String, description: 'Effective place of supply, e.g. "21-Odisha"' }) placeOfSupply: string | null;
  @ApiProperty() isInterState: boolean;
  @ApiProperty({ nullable: true, type: String }) validUntil: string | null;
  @ApiProperty({ nullable: true, type: String }) sentAt: string | null;
  @ApiProperty({ nullable: true, type: String }) viewedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) acceptedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) rejectedAt: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Public share token (set when sent)' }) shareToken: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Public, no-login link: <web>/p/<shareToken>' }) publicUrl: string | null;
  @ApiProperty() shareViewCount: number;
  @ApiProperty({ nullable: true, type: String }) acceptedByName: string | null;
  @ApiProperty({ nullable: true, type: String }) acceptedByEmail: string | null;
  @ApiProperty({ nullable: true, type: String }) acceptedIp: string | null;
  @ApiProperty({ nullable: true, type: String }) rejectionReason: string | null;
  @ApiProperty({ nullable: true, type: String }) acceptedProjectId: string | null;
  @ApiProperty({ nullable: true, type: String }) acceptedInvoiceId: string | null;
  @ApiProperty({ nullable: true, type: String }) introduction: string | null;
  @ApiProperty({ nullable: true, type: String }) terms: string | null;
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ type: [ProposalItemResponseDto] }) items: ProposalItemResponseDto[];
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class ProposalViewResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() viewedAt: string;
  @ApiProperty({ nullable: true, type: String }) ip: string | null;
  @ApiProperty({ nullable: true, type: String }) userAgent: string | null;
}

export class PublicProposalItemDto implements PublicProposalItem {
  @ApiProperty() description: string;
  @ApiProperty({ nullable: true, type: String }) hsnSac: string | null;
  @ApiProperty({ nullable: true, type: String }) unit: string | null;
  @ApiProperty({ enum: BILLING_TYPES }) billingType: BillingType;
  @ApiProperty() quantity: string;
  @ApiProperty() unitPrice: string;
  @ApiProperty() discount: string;
  @ApiProperty() taxRate: string;
  @ApiProperty() amount: string;
}

export class PublicProposalDto implements PublicProposal {
  @ApiProperty() number: string;
  @ApiProperty() title: string;
  @ApiProperty({ enum: PROPOSAL_STATUSES }) status: ProposalStatusValue;
  @ApiProperty() currency: string;
  @ApiProperty({ nullable: true, type: String }) introduction: string | null;
  @ApiProperty({ nullable: true, type: String }) terms: string | null;
  @ApiProperty({ nullable: true, type: String }) validUntil: string | null;
  @ApiProperty({ nullable: true, type: String }) sentAt: string | null;
  @ApiProperty() isExpired: boolean;
  @ApiProperty() canRespond: boolean;
  @ApiProperty({ type: Object }) supplier: PublicProposal['supplier'];
  @ApiProperty({ type: Object }) customer: PublicProposal['customer'];
  @ApiProperty({ nullable: true, type: String }) placeOfSupply: string | null;
  @ApiProperty() isInterState: boolean;
  @ApiProperty({ type: [PublicProposalItemDto] }) items: PublicProposalItemDto[];
  @ApiProperty() subtotal: string;
  @ApiProperty() discountTotal: string;
  @ApiProperty() cgstTotal: string;
  @ApiProperty() sgstTotal: string;
  @ApiProperty() igstTotal: string;
  @ApiProperty() taxTotal: string;
  @ApiProperty() total: string;
  @ApiProperty({ nullable: true, type: String }) acceptedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) acceptedByName: string | null;
  @ApiProperty({ nullable: true, type: String }) rejectedAt: string | null;
}

export class ProposalAcceptResultDto implements ProposalAcceptResult {
  @ApiProperty({ type: PublicProposalDto }) proposal: PublicProposalDto;
  @ApiProperty({ nullable: true, type: String }) projectId: string | null;
  @ApiProperty({ nullable: true, type: String }) invoiceId: string | null;
  @ApiProperty({ nullable: true, type: String }) dealId: string | null;
}
