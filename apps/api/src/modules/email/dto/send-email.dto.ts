import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsEmail, IsObject, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

export class SendEmailDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() clientId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() contactId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string;
  @ApiProperty() @IsEmail() to: string;
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @IsEmail({}, { each: true }) cc?: string[];
  @ApiPropertyOptional({ description: 'Required unless templateId is given' })
  @ValidateIf((o: SendEmailDto) => !o.templateId || o.subject !== undefined)
  @IsString()
  @MaxLength(300)
  subject?: string;
  @ApiPropertyOptional({ description: 'HTML body. Required unless templateId is given' })
  @ValidateIf((o: SendEmailDto) => !o.templateId || o.html !== undefined)
  @IsString()
  @MaxLength(500_000)
  html?: string;
  @ApiPropertyOptional({ format: 'uuid', description: 'Email template; subject/html default to its rendered content' }) @IsOptional() @IsUUID() templateId?: string;
  @ApiPropertyOptional({ description: 'Extra template variables, merged over client/contact/lead/user context' }) @IsOptional() @IsObject() variables?: Record<string, unknown>;
}
