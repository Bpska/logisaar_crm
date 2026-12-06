import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { BILLING_TYPES } from '@logisaar/shared-types';
import type { BillingType, ServicePackageDto } from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

export class CreateServicePackageDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() serviceId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) description?: string | null;
  @ApiProperty({ description: 'INR decimal string (pre-tax unit price)' }) @IsMoney() defaultPriceInr: string;
  @ApiPropertyOptional({ default: 1, minimum: 0.01 }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(99_999_999) defaultQty?: number;
  @ApiPropertyOptional({ default: 'unit', example: 'month' }) @IsOptional() @IsString() @MinLength(1) @MaxLength(40) unit?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Tax row (GST rate); its rate wins over gstRate' }) @IsOptional() @IsUUID() taxRateId?: string | null;
  @ApiPropertyOptional({ default: 18, description: 'GST percent used when taxRateId is not set' }) @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) gstRate?: number;
  @ApiPropertyOptional({ example: '998314' }) @IsOptional() @IsString() @MaxLength(20) hsnSac?: string | null;
  @ApiPropertyOptional({ enum: BILLING_TYPES }) @IsOptional() @IsIn(BILLING_TYPES) billingType?: BillingType;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateServicePackageDto extends PartialType(CreateServicePackageDto) {}

export class ListServicePackagesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() serviceId?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

export class ServicePackageResponseDto implements ServicePackageDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty({ nullable: true, type: Object }) service: { id: string; name: string; type: string } | null;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() defaultPriceInr: string;
  @ApiProperty() defaultQty: string;
  @ApiProperty() unit: string;
  @ApiProperty({ nullable: true, type: String }) taxRateId: string | null;
  @ApiProperty({ nullable: true, type: Object }) taxRate: { id: string; name: string; rate: string } | null;
  @ApiProperty({ description: 'Effective GST percent (tax row rate, else gstRate)' }) effectiveGstRate: string;
  @ApiProperty() gstRate: string;
  @ApiProperty({ nullable: true, type: String }) hsnSac: string | null;
  @ApiProperty({ enum: BILLING_TYPES }) billingType: BillingType;
  @ApiProperty() isActive: boolean;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
