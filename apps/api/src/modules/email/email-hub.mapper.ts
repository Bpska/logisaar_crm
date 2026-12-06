import { isoOrNull } from '../../common/mapping/serialize';
import type { UnsubscribeResponseDto } from './dto/unsubscribe.dto';
import type { UnsubscribeRow } from './email-hub.repository';

export function toUnsubscribeDto(row: UnsubscribeRow): UnsubscribeResponseDto {
  return {
    id: row.id,
    email: row.email,
    clientId: row.clientId,
    contactId: row.contactId,
    leadId: row.leadId,
    reason: row.reason,
    source: row.source,
    at: isoOrNull(row.at) as string,
  };
}
