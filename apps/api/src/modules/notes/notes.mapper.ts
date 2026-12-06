import { isoOrNull, toUserRef } from '../../common/mapping/serialize';
import type { NoteResponseDto } from './dto/note.dto';
import type { NoteRow } from './notes.repository';

export function toNoteDto(row: NoteRow): NoteResponseDto {
  return {
    id: row.id,
    entityType: row.entityType,
    entityId: row.entityId,
    body: row.body,
    bodyJson: row.bodyJson && typeof row.bodyJson === 'object' && !Array.isArray(row.bodyJson) ? (row.bodyJson as Record<string, unknown>) : null,
    isPinned: row.isPinned,
    isClientVisible: row.isClientVisible,
    author: toUserRef(row.author),
    createdAt: row.createdAt.toISOString(),
    updatedAt: isoOrNull(row.updatedAt) as string,
  };
}
