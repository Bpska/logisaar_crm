import { isoOrNull, toUserRef } from '../../common/mapping/serialize';
import type { ApiKeyResponseDto } from './dto/api-key.dto';
import type { ApiKeyRow } from './api-keys.repository';

export function toApiKeyDto(row: ApiKeyRow): ApiKeyResponseDto {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    scopes: row.scopes,
    lastUsedAt: isoOrNull(row.lastUsedAt),
    revokedAt: isoOrNull(row.revokedAt),
    createdBy: toUserRef(row.createdBy),
    createdAt: row.createdAt.toISOString(),
  };
}
