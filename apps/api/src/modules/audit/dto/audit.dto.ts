import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { AuditLogDto, UserRef } from '@logisaar/shared-types';
import { EntityType } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDate, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToArray } from '../../../common/pagination/list-query.dto';

const ENTITY_TYPES = Object.values(EntityType) as EntityType[];

export class ListAuditLogsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() actorId?: string;
  @ApiPropertyOptional({ enum: ENTITY_TYPES }) @IsOptional() @EmptyToUndefined() @IsIn(ENTITY_TYPES) entityType?: EntityType;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @EmptyToUndefined() @IsUUID() entityId?: string;
  @ApiPropertyOptional({ type: [String], description: 'Exact action(s), e.g. create,update,delete,file.create' }) @IsOptional() @ToArray() @IsString({ each: true }) action?: string[];
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'createdAt >=' }) @IsOptional() @Type(() => Date) @IsDate() from?: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'createdAt <=' }) @IsOptional() @Type(() => Date) @IsDate() to?: Date;
}

export class AuditLogResponseDto implements AuditLogDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) actorId: string | null;
  @ApiProperty({ nullable: true, type: Object }) actor: UserRef | null;
  @ApiProperty() action: string;
  @ApiProperty({ nullable: true, enum: ENTITY_TYPES }) entityType: string | null;
  @ApiProperty({ nullable: true, type: String }) entityId: string | null;
  @ApiProperty({ nullable: true, type: Object, description: 'Changed fields before (full snapshot on delete)' }) before: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: Object, description: 'Changed fields after (full snapshot on create)' }) after: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: String }) ip: string | null;
  @ApiProperty({ nullable: true, type: String }) userAgent: string | null;
  @ApiProperty({ nullable: true, type: String }) requestId: string | null;
  @ApiProperty() createdAt: string;
}
