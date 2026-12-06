import { isoOrNull } from '../../common/mapping/serialize';
import type {
  OnboardingChecklistResponseDto,
  OnboardingItemResponseDto,
  OnboardingTemplateItemResponseDto,
  OnboardingTemplateResponseDto,
} from './dto/onboarding.dto';
import type { OnboardingChecklistRow, OnboardingItemRow, OnboardingTemplateRow } from './onboarding.repository';

export function toOnboardingItemDto(row: OnboardingItemRow): OnboardingItemResponseDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    position: row.position,
    isRequired: row.isRequired,
    requiresClientInput: row.requiresClientInput,
    assigneeId: row.assigneeId,
    dueDate: isoOrNull(row.dueDate),
    completedAt: isoOrNull(row.completedAt),
    notes: row.notes,
  };
}

export function toChecklistDto(row: OnboardingChecklistRow): OnboardingChecklistResponseDto {
  return {
    id: row.id,
    clientId: row.clientId,
    projectId: row.projectId,
    templateId: row.templateId,
    name: row.name,
    stage: row.stage,
    progressPercent: row.progressPercent,
    startedAt: isoOrNull(row.startedAt),
    completedAt: isoOrNull(row.completedAt),
    items: row.items.map(toOnboardingItemDto),
  };
}

/** Checklist shape for a client that has none yet (the web shows its empty state). */
export function emptyChecklistDto(clientId: string, stage: OnboardingChecklistResponseDto['stage']): OnboardingChecklistResponseDto {
  return {
    id: '',
    clientId,
    projectId: null,
    templateId: null,
    name: '',
    stage,
    progressPercent: 0,
    startedAt: null,
    completedAt: null,
    items: [],
  };
}

export function toTemplateItemDto(row: OnboardingTemplateRow['items'][number]): OnboardingTemplateItemResponseDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    position: row.position,
    isRequired: row.isRequired,
    requiresClientInput: row.requiresClientInput,
    dueOffsetDays: row.dueOffsetDays,
  };
}

export function toTemplateDto(row: OnboardingTemplateRow): OnboardingTemplateResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    serviceId: row.serviceId,
    isDefault: row.isDefault,
    items: row.items.map(toTemplateItemDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
