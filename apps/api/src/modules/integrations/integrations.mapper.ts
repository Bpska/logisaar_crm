import { isoOrNull, jsonObject } from '../../common/mapping/serialize';
import type { IntegrationResponseDto } from './dto/integration.dto';
import type { IntegrationRow } from './integrations.repository';

/** `credentialKeys` comes from the caller (decrypted key names), never the secrets themselves. */
export function toIntegrationDto(row: IntegrationRow, credentialKeys: string[] = []): IntegrationResponseDto {
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    status: row.status,
    config: jsonObject(row.config),
    externalAccountId: row.externalAccountId,
    hasCredentials: Boolean(row.credentialsEncrypted),
    credentialKeys,
    lastSyncedAt: isoOrNull(row.lastSyncedAt),
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
