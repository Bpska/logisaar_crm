import { jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { AuditLogResponseDto } from './dto/audit.dto';
import type { AuditLogRow } from './audit.repository';

export function toAuditLogDto(row: AuditLogRow): AuditLogResponseDto {
  return {
    id: row.id,
    actorId: row.actorId,
    actor: toUserRef(row.actor),
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    before: row.before === null ? null : jsonObject(row.before),
    after: row.after === null ? null : jsonObject(row.after),
    ip: row.ip,
    userAgent: row.userAgent,
    requestId: row.requestId,
    createdAt: row.createdAt.toISOString(),
  };
}
