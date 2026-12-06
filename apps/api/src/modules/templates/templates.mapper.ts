import type { Prisma } from '@prisma/client';
import { decimalToString } from '../../common/mapping/serialize';
import { parseChecklist } from '../tasks/checklist';
import type { ProjectTemplateResponseDto, TemplateTaskResponseDto } from './dto/project-template.dto';
import type { ProjectTemplateRow, TemplateTaskRow } from './templates.repository';

/** Pure: reads `project_templates.milestones` JSON (`[{ name, offsetDays }]`) defensively. */
export function parseMilestoneBlueprints(value: Prisma.JsonValue): { name: string; offsetDays: number }[] {
  if (!Array.isArray(value)) return [];
  const out: { name: string; offsetDays: number }[] = [];
  for (const raw of value) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && typeof raw.name === 'string') {
      out.push({ name: raw.name, offsetDays: typeof raw.offsetDays === 'number' ? raw.offsetDays : 0 });
    }
  }
  return out;
}

export function toTemplateTaskDto(row: TemplateTaskRow): TemplateTaskResponseDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    priority: row.priority,
    estimateHours: decimalToString(row.estimateHours),
    dueOffsetDays: row.dueOffsetDays,
    milestoneName: row.milestoneName,
    checklist: parseChecklist(row.checklist),
    labels: row.labels,
    position: row.position,
  };
}

export function toProjectTemplateDto(row: ProjectTemplateRow): ProjectTemplateResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    serviceId: row.serviceId,
    service: row.service,
    durationDays: row.durationDays,
    milestones: parseMilestoneBlueprints(row.milestones),
    isActive: row.isActive,
    tasks: row.templateTasks.map(toTemplateTaskDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
