import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { FileDto, UserRef } from '@logisaar/shared-types';
import { EntityType } from '@prisma/client';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

export const FILE_ENTITY_TYPES = Object.values(EntityType) as EntityType[];

/** Multipart text fields that accompany the `file` part. */
export class UploadFileDto {
  @ApiProperty({ enum: FILE_ENTITY_TYPES, example: 'client' }) @IsIn(FILE_ENTITY_TYPES) entityType: EntityType;
  @ApiProperty({ format: 'uuid' }) @IsUUID() entityId: string;
  @ApiPropertyOptional({ example: 'brand-assets' }) @IsOptional() @EmptyToUndefined() @IsString() @MaxLength(100) folder?: string;
  @ApiPropertyOptional({ description: 'Visible in the client portal (portal uploads are always visible)' }) @IsOptional() @ToBoolean() @IsBoolean() isClientVisible?: boolean;
}

export class UploadFileBodyDoc extends UploadFileDto {
  @ApiProperty({ type: 'string', format: 'binary' }) file: unknown;
}

export class ListFilesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: FILE_ENTITY_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(FILE_ENTITY_TYPES) entityType?: EntityType;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() entityId?: string;
  @ApiPropertyOptional() @IsOptional() @EmptyToUndefined() @IsString() @MaxLength(100) folder?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() uploadedById?: string;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isClientVisible?: boolean;
}

export class FileResponseDto implements FileDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ description: 'Original file name' }) name: string;
  @ApiProperty() mimeType: string;
  @ApiProperty() size: number;
  @ApiProperty({ description: 'Directly fetchable, expiring download link' }) url: string;
  @ApiProperty({ enum: FILE_ENTITY_TYPES }) entityType: string;
  @ApiProperty({ format: 'uuid' }) entityId: string;
  @ApiProperty({ nullable: true, type: String }) folder: string | null;
  @ApiProperty() isClientVisible: boolean;
  @ApiProperty({ nullable: true, type: Object }) uploadedBy: UserRef | null;
  @ApiProperty() createdAt: string;
}
