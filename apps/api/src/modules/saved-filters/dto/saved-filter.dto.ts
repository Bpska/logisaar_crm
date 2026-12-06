import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { SavedFilterDto } from '@logisaar/shared-types';
import { IsObject, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { EmptyToUndefined, ListQueryDto } from '../../../common/pagination/list-query.dto';

export class CreateSavedFilterDto {
  @ApiProperty({ example: 'clients', description: 'The list this filter applies to, e.g. "clients", "leads"' })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  resource: string;

  @ApiProperty() @IsString() @MinLength(1) @MaxLength(100) name: string;

  @ApiProperty({ type: Object, description: 'The list-query params to restore (filters, sort, q)' })
  @IsObject()
  query: Record<string, unknown>;
}

export class ListSavedFiltersQueryDto extends ListQueryDto {
  @ApiPropertyOptional() @IsOptional() @EmptyToUndefined() @IsString() @MaxLength(60) resource?: string;
}

export class SavedFilterResponseDto implements SavedFilterDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() resource: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: Object }) query: Record<string, unknown>;
  @ApiProperty() createdAt: string;
  @ApiProperty() updatedAt: string;
}
