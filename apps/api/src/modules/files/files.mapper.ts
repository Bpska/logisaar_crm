import { toUserRef } from '../../common/mapping/serialize';
import type { FileResponseDto } from './dto/file.dto';
import type { FileRow } from './files.repository';

/** `url` is resolved by the service (presigning is async). */
export function toFileDto(row: FileRow, url: string): FileResponseDto {
  return {
    id: row.id,
    name: row.originalName,
    mimeType: row.mimeType,
    size: row.sizeBytes,
    url,
    entityType: row.entityType,
    entityId: row.entityId,
    folder: row.folder,
    isClientVisible: row.isClientVisible,
    uploadedBy: toUserRef(row.uploadedBy),
    createdAt: row.createdAt.toISOString(),
  };
}
