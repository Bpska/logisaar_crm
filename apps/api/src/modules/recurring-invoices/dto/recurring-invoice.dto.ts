import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDate, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';
import { InvoiceItemInputDto } from '../../invoices/dto/invoice-input.dto';

export const BILLING_FREQUENCIES = ['weekly', 'monthly', 'quarterly', 'half_yearly', 'yearly'] as const;
export const RECURRING_STATUSES = ['active', 'paused', 'ended'] as const;
export type BillingFrequencyValue = (typeof BILLING_FREQUENCIES)[number];
export type RecurringStatusValue = (typeof RECURRING_STATUSES)[number];

export class CreateRecurringInvoiceDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientId: string;
  @ApiProperty({ example: 'CarePlus SEO retainer (monthly)' }) @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiProperty({ enum: BILLING_FREQUENCIES }) @IsIn(BILLING_FREQUENCIES) frequency: BillingFrequencyValue;
  @ApiPropertyOptional({ default: 1, description: 'Every N frequency units' }) @IsOptional() @IsInt() @Min(1) @Max(24) intervalCount?: number;
  @ApiProperty({ type: String, format: 'date-time', description: 'First run; the first invoice is generated when nextRunAt passes' })
  @Type(() => Date)
  @IsDate()
  startDate: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) @IsOptional() @Type(() => Date) @IsDate() endDate?: Date;
  @ApiPropertyOptional({ default: 15 }) @IsOptional() @IsInt() @Min(0) @Max(365) dueInDays?: number;
  @ApiPropertyOptional({ default: false, description: 'Email each generated invoice automatically' }) @IsOptional() @IsBoolean() autoSend?: boolean;
  @ApiPropertyOptional({ example: '21', description: 'Place-of-supply GST state code. Defaults to the client state' })
  @IsOptional()
  @Matches(/^\d{2}$/, { message: 'placeOfSupply must be a 2-digit GST state code' })
  placeOfSupply?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) notes?: string;
  @ApiProperty({ type: [InvoiceItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemInputDto)
  items: InvoiceItemInputDto[];
}

export class UpdateRecurringInvoiceDto extends PartialType(CreateRecurringInvoiceDto) {
  @ApiPropertyOptional({ enum: ['active', 'paused'], description: 'Pause or resume the schedule' })
  @IsOptional()
  @IsIn(['active', 'paused'])
  status?: 'active' | 'paused';
}

export class ListRecurringInvoicesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: RECURRING_STATUSES, isArray: true }) @IsOptional() @ToArray() @IsIn(RECURRING_STATUSES, { each: true }) status?: RecurringStatusValue[];
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
}

export class RecurringItemResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty() description: string;
  @ApiProperty({ nullable: true, type: String }) hsnSac: string | null;
  @ApiProperty() quantity: string;
  @ApiProperty() unitPrice: string;
  @ApiProperty() taxRate: string;
  @ApiProperty() position: number;
}

export class RecurringInvoiceResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ type: Object }) client: { id: string; name: string };
  @ApiProperty() title: string;
  @ApiProperty({ enum: BILLING_FREQUENCIES }) frequency: string;
  @ApiProperty() intervalCount: number;
  @ApiProperty({ format: 'date-time' }) startDate: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) endDate: string | null;
  @ApiProperty({ format: 'date-time' }) nextRunAt: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) lastRunAt: string | null;
  @ApiProperty() dueInDays: number;
  @ApiProperty({ enum: RECURRING_STATUSES }) status: string;
  @ApiProperty({ nullable: true, type: String }) placeOfSupply: string | null;
  @ApiProperty() isInterState: boolean;
  @ApiProperty() autoSend: boolean;
  @ApiProperty() subtotal: string;
  @ApiProperty() taxTotal: string;
  @ApiProperty() total: string;
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ type: [RecurringItemResponseDto] }) items: RecurringItemResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}
