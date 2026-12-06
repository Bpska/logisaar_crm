import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import type { UserRef } from '@logisaar/shared-types';
import { ArrayUnique, IsArray, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ListQueryDto } from '../../../common/pagination/list-query.dto';

export class CreateTeamDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() leadId?: string | null;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateTeamDto extends PartialType(CreateTeamDto) {}
export class ListTeamsQueryDto extends ListQueryDto {}

export class TeamResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty({ nullable: true }) lead: UserRef | null;
  @ApiProperty({ isArray: true }) members: UserRef[];
  @ApiProperty() createdAt: string;
}
