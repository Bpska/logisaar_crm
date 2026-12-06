import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import type { EntityType } from '@prisma/client';
import type { UserRef } from '@logisaar/shared-types';
import { IsBoolean, IsIn, IsObject, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';
import { ENTITY_TYPES } from '../../entity-refs/entity-refs.service';

export class CreateNoteDto {
  @ApiProperty({ enum: ENTITY_TYPES }) @IsIn(ENTITY_TYPES) entityType: EntityType;
  @ApiProperty({ format: 'uuid' }) @IsUUID() entityId: string;
  @ApiProperty({ description: 'Plain-text body (also the search/preview text)' }) @IsString() @MinLength(1) @MaxLength(20_000) body: string;
  @ApiPropertyOptional({ description: 'TipTap JSON document' }) @IsOptional() @IsObject() bodyJson?: Record<string, unknown>;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPinned?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isClientVisible?: boolean;
}

/** The target record of a note cannot be changed after creation. */
export class UpdateNoteDto extends PartialType(OmitType(CreateNoteDto, ['entityType', 'entityId'] as const)) {}

export class ListNotesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ENTITY_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(ENTITY_TYPES) entityType?: EntityType;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() entityId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() authorId?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isPinned?: boolean;
}

export class NoteResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ENTITY_TYPES }) entityType: EntityType;
  @ApiProperty() entityId: string;
  @ApiProperty() body: string;
  @ApiProperty({ nullable: true, type: Object }) bodyJson: Record<string, unknown> | null;
  @ApiProperty() isPinned: boolean;
  @ApiProperty() isClientVisible: boolean;
  @ApiProperty({ nullable: true, type: Object }) author: UserRef | null;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
