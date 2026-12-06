import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CHANNELS } from '@logisaar/shared-types';
import type { Channel } from '@logisaar/shared-types';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto, ToBoolean } from '../../../common/pagination/list-query.dto';

export class CreateCannedResponseDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) title: string;
  @ApiProperty({ description: 'Typed as /shortcut in the composer; letters, numbers, underscore and dash only' })
  @IsString()
  @Matches(/^[a-z0-9_-]{1,50}$/i, { message: 'shortcut may only contain letters, numbers, _ and -' })
  shortcut: string;
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(20_000) body: string;
  @ApiPropertyOptional({ enum: CHANNELS, description: 'Omit for any channel' }) @IsOptional() @IsIn(CHANNELS) channel?: Channel;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateCannedResponseDto extends PartialType(CreateCannedResponseDto) {}

export class ListCannedResponsesQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: CHANNELS }) @IsOptional() @EmptyToUndefined() @IsIn(CHANNELS) channel?: Channel;
  @ApiPropertyOptional() @IsOptional() @ToBoolean() @IsBoolean() isActive?: boolean;
}

export class CannedResponseResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() title: string;
  @ApiProperty() shortcut: string;
  @ApiProperty() body: string;
  @ApiProperty({ enum: CHANNELS, nullable: true }) channel: Channel | null;
  @ApiProperty() isActive: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}
