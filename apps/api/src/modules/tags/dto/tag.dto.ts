import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import type { EntityType } from '@prisma/client';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';
import { ENTITY_TYPES } from '../../entity-refs/entity-refs.service';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export class CreateTagDto {
  @ApiProperty({ example: 'VIP' }) @IsString() @MinLength(1) @MaxLength(60) name: string;
  @ApiPropertyOptional({ example: '#2563eb' }) @IsOptional() @Matches(HEX_COLOR, { message: 'color must be a #RRGGBB hex value' }) color?: string;
}
export class UpdateTagDto extends PartialType(CreateTagDto) {}

export class ListTagsQueryDto extends ListQueryDto {}

export class TagTargetDto {
  @ApiProperty({ enum: ENTITY_TYPES }) @IsIn(ENTITY_TYPES) entityType: EntityType;
  @ApiProperty({ format: 'uuid' }) @IsUUID() entityId: string;
}

export class TagsByEntityQueryDto {
  @ApiProperty({ enum: ENTITY_TYPES }) @EmptyToUndefined() @IsIn(ENTITY_TYPES) entityType: EntityType;
  @ApiProperty({ format: 'uuid' }) @EmptyToUndefined() @IsUUID() entityId: string;
}

export class TagResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true }) color: string | null;
  @ApiProperty({ description: 'Number of records carrying this tag' }) usageCount: number;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}

export class TagAttachmentResponseDto {
  @ApiProperty() tagId: string;
  @ApiProperty({ enum: ENTITY_TYPES }) entityType: EntityType;
  @ApiProperty() entityId: string;
  @ApiProperty({ description: 'False when the tag was already attached / detached' }) changed: boolean;
}
