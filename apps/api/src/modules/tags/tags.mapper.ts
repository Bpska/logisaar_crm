import type { TagResponseDto } from './dto/tag.dto';
import type { TagRow } from './tags.repository';

export function toTagDto(row: TagRow): TagResponseDto {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    usageCount: row._count.taggables,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
