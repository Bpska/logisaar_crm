import { jsonObject } from '../../common/mapping/serialize';
import type { SavedFilterResponseDto } from './dto/saved-filter.dto';
import type { SavedFilterRow } from './saved-filters.repository';

export function toSavedFilterDto(row: SavedFilterRow): SavedFilterResponseDto {
  return {
    id: row.id,
    resource: row.resource,
    name: row.name,
    query: jsonObject(row.query),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
