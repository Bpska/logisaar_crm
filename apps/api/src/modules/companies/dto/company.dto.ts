import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

export class CreateCompanyDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) legalName?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) industry?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUrl({ require_protocol: true }) website?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) phone?: string | null;
  @ApiPropertyOptional({ example: '11-50' }) @IsOptional() @IsString() @MaxLength(32) size?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, { message: 'gstin is invalid' }) gstin?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/, { message: 'pan is invalid' }) pan?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{2}$/) stateCode?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) placeOfSupply?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine1?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) addressLine2?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) city?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) state?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) country?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{6}$/) pincode?: string | null;
}

export class UpdateCompanyDto extends PartialType(CreateCompanyDto) {}

export class ListCompaniesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'Case-insensitive contains' })
  @IsOptional()
  @EmptyToUndefined()
  @IsString()
  @MaxLength(120)
  industry?: string;
}

export class CompanyResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) legalName: string | null;
  @ApiProperty({ nullable: true, type: String }) industry: string | null;
  @ApiProperty({ nullable: true, type: String }) website: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) size: string | null;
  @ApiProperty({ nullable: true, type: String }) gstin: string | null;
  @ApiProperty({ nullable: true, type: String }) pan: string | null;
  @ApiProperty({ nullable: true, type: String }) stateCode: string | null;
  @ApiProperty({ nullable: true, type: String }) placeOfSupply: string | null;
  @ApiProperty({ nullable: true, type: String }) addressLine1: string | null;
  @ApiProperty({ nullable: true, type: String }) addressLine2: string | null;
  @ApiProperty({ nullable: true, type: String }) city: string | null;
  @ApiProperty({ nullable: true, type: String }) state: string | null;
  @ApiProperty() country: string;
  @ApiProperty({ nullable: true, type: String }) pincode: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
