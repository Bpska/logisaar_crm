import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray, ToBoolean } from '../../../common/pagination/list-query.dto';

export const TAX_TYPES = ['cgst', 'sgst', 'igst', 'cess'] as const;
export type TaxTypeValue = (typeof TAX_TYPES)[number];

export class CreateTaxDto {
  @ApiProperty({ example: 'CGST 9%' }) @IsString() @MinLength(1) @MaxLength(100) name: string;
  @ApiProperty({ example: '9.00', description: 'Percent, 0-100, up to 2 fraction digits' })
  @Transform(({ value }) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : value))
  @Matches(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, { message: 'rate must be between 0 and 100 with at most 2 fraction digits' })
  rate: string;
  @ApiProperty({ enum: TAX_TYPES }) @IsIn(TAX_TYPES) type: TaxTypeValue;
  @ApiPropertyOptional({ example: '998314', description: 'HSN / SAC code' }) @IsOptional() @IsString() @MaxLength(20) hsnSac?: string;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateTaxDto extends PartialType(CreateTaxDto) {}

export class ListTaxesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: TAX_TYPES, isArray: true }) @IsOptional() @ToArray() @IsIn(TAX_TYPES, { each: true }) type?: TaxTypeValue[];
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional({ description: 'Exact HSN/SAC' }) @IsOptional() @EmptyToUndefined() @IsString() hsnSac?: string;
}

export class TaxResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ example: '9.00' }) rate: string;
  @ApiProperty({ enum: TAX_TYPES }) type: string;
  @ApiProperty({ nullable: true, type: String }) hsnSac: string | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}
