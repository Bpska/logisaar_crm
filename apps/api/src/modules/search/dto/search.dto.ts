import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  SEARCH_ENTITY_TYPES,
  type SearchEntityType,
  type SearchResponse,
  type SearchResultGroup,
  type SearchResultItem,
} from '@logisaar/shared-types';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ToArray } from '../../../common/pagination/list-query.dto';
import { SEARCH_MAX_LENGTH, SEARCH_MAX_LIMIT } from '../search-query.builder';

export class SearchQueryDto {
  @ApiPropertyOptional({ description: 'Search text (min 2 characters; shorter returns no groups)', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_MAX_LENGTH * 2)
  q?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: SEARCH_MAX_LIMIT, default: 5, description: 'Max results per entity type' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SEARCH_MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({ enum: SEARCH_ENTITY_TYPES, isArray: true, description: 'Restrict to these entity types (a,b)' })
  @IsOptional()
  @ToArray()
  @IsIn(SEARCH_ENTITY_TYPES, { each: true })
  types?: SearchEntityType[];
}

export class SearchResultItemDto implements SearchResultItem {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: SEARCH_ENTITY_TYPES }) type: SearchEntityType;
  @ApiProperty() title: string;
  @ApiProperty({ nullable: true, type: String }) subtitle: string | null;
  @ApiProperty({ description: 'Frontend route' }) url: string;
}

export class SearchResultGroupDto implements SearchResultGroup {
  @ApiProperty({ enum: SEARCH_ENTITY_TYPES }) type: SearchEntityType;
  @ApiProperty() label: string;
  @ApiProperty({ type: [SearchResultItemDto] }) items: SearchResultItemDto[];
}

export class SearchResponseDto implements SearchResponse {
  @ApiProperty() q: string;
  @ApiProperty() total: number;
  @ApiProperty({ type: [SearchResultGroupDto] }) groups: SearchResultGroupDto[];
}
