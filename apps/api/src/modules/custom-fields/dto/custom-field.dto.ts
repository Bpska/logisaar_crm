import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import type { CustomFieldType, EntityType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Matches, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';
import { ENTITY_TYPES } from '../../entity-refs/entity-refs.service';

export const CUSTOM_FIELD_TYPES = ['text', 'textarea', 'number', 'currency', 'date', 'boolean', 'select', 'multi_select', 'url', 'email', 'phone'] as const satisfies readonly CustomFieldType[];

export class CustomFieldOptionDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) value: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) label: string;
}

export class CreateCustomFieldDto {
  @ApiProperty({ enum: ENTITY_TYPES }) @IsIn(ENTITY_TYPES) entityType: EntityType;
  @ApiProperty({ example: 'budget_range', description: 'Machine key: lowercase letters, digits and underscores' })
  @IsString()
  @Matches(/^[a-z][a-z0-9_]{0,59}$/, { message: 'key must be snake_case (a-z, 0-9, _) and start with a letter' })
  key: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) label: string;
  @ApiProperty({ enum: CUSTOM_FIELD_TYPES }) @IsIn(CUSTOM_FIELD_TYPES) fieldType: CustomFieldType;
  @ApiPropertyOptional({ type: [CustomFieldOptionDto], description: 'Required for select / multi_select' })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CustomFieldOptionDto)
  options?: CustomFieldOptionDto[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isRequired?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) position?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) helpText?: string;
}

/** entityType, key and fieldType are immutable once values may exist. */
export class UpdateCustomFieldDto extends PartialType(OmitType(CreateCustomFieldDto, ['entityType', 'key', 'fieldType'] as const)) {}

export class ListCustomFieldsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ENTITY_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(ENTITY_TYPES) entityType?: EntityType;
  @ApiPropertyOptional({ enum: CUSTOM_FIELD_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(CUSTOM_FIELD_TYPES) fieldType?: CustomFieldType;
}

export class CustomFieldResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ENTITY_TYPES }) entityType: EntityType;
  @ApiProperty() key: string;
  @ApiProperty() label: string;
  @ApiProperty({ enum: CUSTOM_FIELD_TYPES }) fieldType: CustomFieldType;
  @ApiProperty({ type: [CustomFieldOptionDto] }) options: { value: string; label: string }[];
  @ApiProperty() isRequired: boolean;
  @ApiProperty() position: number;
  @ApiProperty({ nullable: true }) helpText: string | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class SetCustomFieldValuesDto {
  @ApiProperty({ type: Object, description: 'Map of field key -> value. `null` clears a value. Keys not listed are left unchanged.', example: { budget_range: '1-3 lakh', gst_registered: true } })
  @IsObject()
  values: Record<string, unknown>;
}

export class CustomFieldValuesResponseDto {
  @ApiProperty({ enum: ENTITY_TYPES }) entityType: EntityType;
  @ApiProperty() entityId: string;
  @ApiProperty({ type: Object, description: 'key -> value for every defined field (null when unset)' }) values: Record<string, unknown>;
  @ApiProperty({ type: [CustomFieldResponseDto] }) fields: CustomFieldResponseDto[];
}
