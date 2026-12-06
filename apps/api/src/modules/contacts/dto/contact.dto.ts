import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

const emptyToNull = () => Transform(({ value }) => (value === '' ? null : value));

export class CreateContactDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) firstName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) lastName?: string | null;
  @ApiPropertyOptional() @IsOptional() @emptyToNull() @IsEmail() email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) phone?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(32) whatsappNumber?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(120) designation?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() companyId?: string | null;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPrimary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() whatsappOptIn?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() emailOptIn?: boolean;
}

export class UpdateContactDto extends PartialType(CreateContactDto) {}

export class ListContactsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() companyId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() leadId?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isPrimary?: boolean;
}

export class ContactResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty({ nullable: true, type: String }) clientId: string | null;
  @ApiProperty({ nullable: true, type: Object }) client: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) companyId: string | null;
  @ApiProperty({ nullable: true, type: Object }) company: { id: string; name: string } | null;
  @ApiProperty({ nullable: true, type: String }) leadId: string | null;
  @ApiProperty() firstName: string;
  @ApiProperty({ nullable: true, type: String }) lastName: string | null;
  @ApiProperty() fullName: string;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) phone: string | null;
  @ApiProperty({ nullable: true, type: String }) whatsappNumber: string | null;
  @ApiProperty({ nullable: true, type: String }) designation: string | null;
  @ApiProperty() isPrimary: boolean;
  @ApiProperty() whatsappOptIn: boolean;
  @ApiProperty() emailOptIn: boolean;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
