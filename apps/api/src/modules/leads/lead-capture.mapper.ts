import type { LeadAssignmentConditions } from '@logisaar/shared-types';
import { jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { AssignmentRuleResponseDto, ReminderResponseDto } from './dto/lead-capture.dto';
import type { AssignmentRuleRow, ReminderRow } from './lead-capture.repository';

export function toAssignmentRuleDto(row: AssignmentRuleRow): AssignmentRuleResponseDto {
  return {
    id: row.id,
    name: row.name,
    strategy: row.strategy,
    priority: row.priority,
    isActive: row.isActive,
    conditions: jsonObject(row.conditions) as LeadAssignmentConditions,
    targetTeamId: row.targetTeamId,
    targetTeam: row.targetTeam ? { id: row.targetTeam.id, name: row.targetTeam.name } : null,
    targetUserId: row.targetUserId,
    targetUser: toUserRef(row.targetUser),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toReminderDto(row: ReminderRow, now: Date = new Date()): ReminderResponseDto {
  return {
    id: row.id,
    leadId: row.leadId,
    title: row.title,
    note: row.note,
    dueAt: row.dueAt.toISOString(),
    status: row.status,
    overdue: row.status === 'pending' && row.dueAt < now,
    completedAt: row.completedAt?.toISOString() ?? null,
    user: toUserRef(row.user),
    createdAt: row.createdAt.toISOString(),
  };
}
