import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsObject, IsOptional, IsString, Matches, MaxLength, MinLength, IsEmail, IsUrl } from 'class-validator';

/** '' -> null so the web form can clear an optional field. */
const BlankToNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export class UpdateOrganizationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(1) @MaxLength(200) name?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(200) legalName?: string | null;
  @ApiPropertyOptional({ nullable: true, example: '21AAACL1234A1Z5' })
  @IsOptional()
  @BlankToNull()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(GSTIN, { message: 'gstin must be a valid 15-character GSTIN' })
  gstin?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @Matches(/^[A-Z]{5}\d{4}[A-Z]$/, { message: 'pan must be a valid PAN' }) pan?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'GST state code, e.g. "21" for Odisha' })
  @IsOptional()
  @BlankToNull()
  @Matches(/^\d{2}$/, { message: 'stateCode must be a 2-digit GST state code' })
  stateCode?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(100) placeOfSupply?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(300) addressLine1?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(300) addressLine2?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(100) city?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(100) state?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) country?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(20) pincode?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsString() @MaxLength(30) phone?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsEmail() email?: string | null;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @BlankToNull() @IsUrl({ require_protocol: true }) @MaxLength(300) website?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Logo URL (upload via the files API first)' })
  @IsOptional()
  @BlankToNull()
  @IsString()
  @MaxLength(1000)
  logoUrl?: string | null;
  @ApiPropertyOptional({ example: '#4F46E5', description: 'Primary brand color (hex), used for the client portal theme' })
  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: 'primaryColor must be a 6-digit hex color, e.g. #4F46E5' })
  primaryColor?: string;
  @ApiPropertyOptional({ nullable: true, description: 'Free-text footer printed on invoice PDFs' })
  @IsOptional()
  @BlankToNull()
  @IsString()
  @MaxLength(2000)
  invoiceFooterText?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Welcome message shown on the client portal home/login' })
  @IsOptional()
  @BlankToNull()
  @IsString()
  @MaxLength(2000)
  portalWelcomeMessage?: string | null;
  @ApiPropertyOptional({ example: 'INR' }) @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @ApiPropertyOptional({ example: 'Asia/Kolkata' }) @IsOptional() @IsString() @MaxLength(60) timezone?: string;
  @ApiPropertyOptional({ example: 'LT', description: 'Invoice number prefix: <prefix>/<FY>/<seq>' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9-]{1,10}$/, { message: 'invoicePrefix must be 1-10 letters, digits or dashes' })
  invoicePrefix?: string;
  @ApiPropertyOptional({ description: 'Free-form settings JSON (merged over the stored object)' }) @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

export class OrganizationResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() slug: string;
  @ApiProperty({ nullable: true, type: String }) legalName: string | null;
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
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) website: string | null;
  @ApiProperty({ nullable: true, type: String }) logoUrl: string | null;
  @ApiProperty() primaryColor: string;
  @ApiProperty({ nullable: true, type: String }) invoiceFooterText: string | null;
  @ApiProperty({ nullable: true, type: String }) portalWelcomeMessage: string | null;
  @ApiProperty() currency: string;
  @ApiProperty() timezone: string;
  @ApiProperty() invoicePrefix: string;
  @ApiProperty({ type: Object }) settings: Record<string, unknown>;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

