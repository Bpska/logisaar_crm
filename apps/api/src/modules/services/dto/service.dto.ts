import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { BILLING_TYPES, SERVICE_TYPES } from '@logisaar/shared-types';
import type { BillingType, ServiceType } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsIn, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

const BILLING_FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'half_yearly', 'yearly'] as const;
const CLIENT_SERVICE_STATUSES = ['active', 'paused', 'completed', 'cancelled'] as const;

export class CreateServiceDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) name: string;
  @ApiProperty({ enum: SERVICE_TYPES }) @IsIn(SERVICE_TYPES) type: ServiceType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiPropertyOptional({ description: 'GST SAC code, e.g. 998314' }) @IsOptional() @IsString() @MaxLength(16) sacCode?: string | null;
  @ApiPropertyOptional({ description: 'INR decimal string' }) @IsOptional() @IsMoney() defaultPrice?: string | null;
  @ApiPropertyOptional({ enum: BILLING_TYPES }) @IsOptional() @IsIn(BILLING_TYPES) billingType?: BillingType;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() defaultTaxId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateServiceDto extends PartialType(CreateServiceDto) {}

export class ListServicesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: SERVICE_TYPES, isArray: true }) @IsOptional() @ToArray() @IsIn(SERVICE_TYPES, { each: true }) type?: ServiceType[];
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

export class ServiceResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: SERVICE_TYPES }) type: ServiceType;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true, type: String }) sacCode: string | null;
  @ApiProperty({ nullable: true, type: String }) defaultPrice: string | null;
  @ApiProperty({ enum: BILLING_TYPES }) billingType: BillingType;
  @ApiProperty({ nullable: true, type: String }) defaultTaxId: string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class CreateClientServiceDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientId: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() serviceId: string;
  @ApiProperty({ enum: BILLING_TYPES }) @IsIn(BILLING_TYPES) billingType: BillingType;
  @ApiPropertyOptional({ enum: BILLING_FREQUENCIES, description: 'Required for retainers' }) @IsOptional() @IsIn(BILLING_FREQUENCIES) frequency?: (typeof BILLING_FREQUENCIES)[number] | null;
  @ApiProperty({ description: 'Per cycle (retainer) or total (one-time), INR decimal string' }) @IsMoney() amount: string;
  @ApiProperty() @Type(() => Date) @IsDate() startDate: Date;
  @ApiPropertyOptional() @IsOptional() @Type(() => Date) @IsDate() endDate?: Date | null;
  @ApiPropertyOptional({ enum: CLIENT_SERVICE_STATUSES }) @IsOptional() @IsIn(CLIENT_SERVICE_STATUSES) status?: (typeof CLIENT_SERVICE_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(4000) scope?: string | null;
}
export class UpdateClientServiceDto extends PartialType(CreateClientServiceDto) {}

export class ListClientServicesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() serviceId?: string;
  @ApiPropertyOptional({ enum: CLIENT_SERVICE_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(CLIENT_SERVICE_STATUSES, { each: true }) status?: (typeof CLIENT_SERVICE_STATUSES)[number][];
  @ApiPropertyOptional({ enum: BILLING_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(BILLING_TYPES) billingType?: BillingType;
}

export class CreateRetainerPeriodDto {
  @ApiProperty() @Type(() => Date) @IsDate() periodStart: Date;
  @ApiProperty() @Type(() => Date) @IsDate() periodEnd: Date;
  @ApiProperty({ description: 'Hours included in this period, up to 2 decimals' }) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) hoursIncluded: number;
}

export class RetainerPeriodResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) clientServiceId: string;
  @ApiProperty() periodStart: string;
  @ApiProperty() periodEnd: string;
  @ApiProperty() hoursIncluded: number;
}

export class RetainerUsageResponseDto {
  @ApiProperty({ format: 'uuid' }) clientServiceId: string;
  @ApiProperty({ nullable: true, type: RetainerPeriodResponseDto }) period: RetainerPeriodResponseDto | null;
  @ApiProperty() hoursIncluded: number;
  @ApiProperty() hoursUsed: number;
  @ApiProperty() hoursRemaining: number;
  @ApiProperty() percentUsed: number;
}

export class ClientServiceResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ type: Object }) client: { id: string; name: string };
  @ApiProperty({ format: 'uuid' }) serviceId: string;
  @ApiProperty({ type: Object }) service: { id: string; name: string; type: ServiceType };
  @ApiProperty({ enum: BILLING_TYPES }) billingType: BillingType;
  @ApiProperty({ nullable: true, enum: BILLING_FREQUENCIES }) frequency: string | null;
  @ApiProperty() amount: string;
  @ApiProperty() startDate: string;
  @ApiProperty({ nullable: true, type: String }) endDate: string | null;
  @ApiProperty({ enum: CLIENT_SERVICE_STATUSES }) status: string;
  @ApiProperty({ nullable: true, type: String }) scope: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
