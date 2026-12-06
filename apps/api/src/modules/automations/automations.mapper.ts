import { isoOrNull, jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { AutomationActionDto, AutomationResponseDto, AutomationRunResponseDto } from './dto/automation.dto';
import type { AutomationRow, AutomationRunRow } from './automations.repository';

export function toAutomationDto(row: AutomationRow): AutomationResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    trigger: row.trigger,
    conditions: jsonObject(row.conditions),
    actions: Array.isArray(row.actions) ? (row.actions as unknown as AutomationActionDto[]) : [],
    isActive: row.isActive,
    runCount: row.runCount,
    lastRunAt: isoOrNull(row.lastRunAt),
    createdBy: toUserRef(row.createdBy),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toAutomationRunDto(row: AutomationRunRow): AutomationRunResponseDto {
  return {
    id: row.id,
    automationId: row.automationId,
    status: row.status,
    entityType: row.entityType,
    entityId: row.entityId,
    startedAt: isoOrNull(row.startedAt),
    finishedAt: isoOrNull(row.finishedAt),
    result: row.result && typeof row.result === 'object' && !Array.isArray(row.result) ? (row.result as Record<string, unknown>) : null,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}
