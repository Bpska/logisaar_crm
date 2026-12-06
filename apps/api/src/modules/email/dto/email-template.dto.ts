import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsBoolean, IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

export class CreateEmailTemplateDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(150) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) category?: string;
  @ApiProperty({ example: 'Invoice {{invoice.number}} from Logisaar' }) @IsString() @MinLength(1) @MaxLength(300) subject: string;
  @ApiProperty({ description: 'HTML with `{{variable.path}}` placeholders' }) @IsString() @MinLength(1) @MaxLength(200_000) bodyHtml: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200_000) bodyText?: string;
  @ApiPropertyOptional({ type: [String], description: 'Defaults to the variables detected in subject/body' })
  @IsOptional()
  @IsString({ each: true })
  variables?: string[];
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateEmailTemplateDto extends PartialType(CreateEmailTemplateDto) {}

export class ListEmailTemplatesQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @EmptyToUndefined() @IsString() category?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

export class PreviewEmailTemplateDto {
  @ApiPropertyOptional({ description: 'Variable bag, e.g. { "client": { "name": "Acme" } }' }) @IsOptional() @IsObject() variables?: Record<string, unknown>;
}

export class EmailTemplateResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) category: string | null;
  @ApiProperty() subject: string;
  @ApiProperty() bodyHtml: string;
  @ApiProperty({ nullable: true, type: String }) bodyText: string | null;
  @ApiProperty({ type: [String] }) variables: string[];
  @ApiProperty() isActive: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class EmailTemplatePreviewDto {
  @ApiProperty() subject: string;
  @ApiProperty() bodyHtml: string;
  @ApiProperty({ type: [String] }) missingVariables: string[];
}
