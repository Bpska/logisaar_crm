import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { PAYMENT_METHODS } from './payment-methods';
import type { PaymentMethod } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDate,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsMoney } from '../../../common/mapping/money';

const numberToString = () =>
  Transform(({ value }) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : value));

/** Quantity: positive decimal, up to 2 fraction digits (Decimal(10,2)). */
const IsQuantity = (): PropertyDecorator =>
  applyDecorators(numberToString(), Matches(/^\d{1,8}(\.\d{1,2})?$/, { message: 'must be a decimal with at most 2 fraction digits' }));

/** GST rate in percent, 0-100 with up to 2 fraction digits. */
const IsTaxRate = (): PropertyDecorator =>
  applyDecorators(
    numberToString(),
    Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, { message: 'taxRate must be between 0 and 100 with at most 2 fraction digits' }),
  );

export class InvoiceItemInputDto {
  @ApiProperty({ example: 'Website revamp - final delivery' }) @IsString() @MinLength(1) @MaxLength(500) description: string;
  @ApiPropertyOptional({ example: '998314', description: 'HSN / SAC code' }) @IsOptional() @IsString() @MaxLength(20) hsnSac?: string;
  @ApiPropertyOptional({ example: '1', default: '1' }) @IsOptional() @IsQuantity() quantity?: string;
  @ApiProperty({ example: '350000.00' }) @IsMoney() unitPrice: string;
  @ApiPropertyOptional({ example: '0.00', description: 'Absolute line discount (INR)' }) @IsOptional() @IsMoney() discount?: string;
  @ApiPropertyOptional({ example: '18', default: '18', description: 'Total GST rate %; split into CGST+SGST when intra-state' })
  @IsOptional()
  @IsTaxRate()
  taxRate?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() serviceId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() taxId?: string;
}

export class CreateInvoiceDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientId: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Defaults to now' }) @IsOptional() @Type(() => Date) @IsDate() issueDate?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Defaults to issueDate + 15 days' }) @IsOptional() @Type(() => Date) @IsDate() dueDate?: Date;
  @ApiPropertyOptional({ example: '21', description: 'Place-of-supply GST state code. Defaults to the client state' })
  @IsOptional()
  @Matches(/^\d{2}$/, { message: 'placeOfSupply must be a 2-digit GST state code' })
  placeOfSupply?: string;
  @ApiPropertyOptional({ example: 'INR' }) @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) terms?: string;
  @ApiProperty({ type: [InvoiceItemInputDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => InvoiceItemInputDto)
  items: InvoiceItemInputDto[];
}

/** Drafts accept every field; once sent only dueDate, notes and terms may change. */
export class UpdateInvoiceDto extends PartialType(CreateInvoiceDto) {}

export class SendInvoiceDto {
  @ApiPropertyOptional({ description: 'Recipient. Defaults to the primary contact / client email' }) @IsOptional() @IsEmail() to?: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsEmail({}, { each: true }) cc?: string[];
  @ApiPropertyOptional({ description: 'Optional personal note included in the email' }) @IsOptional() @IsString() @MaxLength(2000) message?: string;
}

export class CreatePaymentLinkDto {
  @ApiPropertyOptional({ description: 'Defaults to the primary contact email' }) @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional({ description: 'Defaults to the primary contact phone' }) @IsOptional() @IsString() @MaxLength(20) phone?: string;
}

export class CreatePaymentDto {
  @ApiProperty({ example: '53100.00', description: 'Cash received (excluding TDS)' }) @IsMoney() amount: string;
  @ApiPropertyOptional({ example: '0.00', description: 'TDS deducted by the client; settles the invoice like cash' }) @IsOptional() @IsMoney() tdsAmount?: string;
  @ApiProperty({ enum: PAYMENT_METHODS }) @IsIn(PAYMENT_METHODS) method: PaymentMethod;
  @ApiPropertyOptional({ description: 'UTR / cheque no / transaction id' }) @IsOptional() @IsString() @MaxLength(200) reference?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'Defaults to now' }) @IsOptional() @Type(() => Date) @IsDate() paidAt?: Date;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}
