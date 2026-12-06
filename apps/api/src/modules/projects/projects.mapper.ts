import { decimalToString, isoOrNull, toUserRef } from '../../common/mapping/serialize';
import type {
  CalendarResponseDto,
  GanttResponseDto,
  MilestoneResponseDto,
  ProjectMemberResponseDto,
  ProjectResponseDto,
  WeeklyUpdateDraftResponseDto,
} from './dto/project.dto';
import type { MilestoneRow, ProjectMemberRow, ProjectRow, WeeklyUpdateDraftRow } from './projects.repository';

export function toProjectMemberDto(row: ProjectMemberRow | ProjectRow['members'][number]): ProjectMemberResponseDto {
  return { id: row.id, projectId: row.projectId, userId: row.userId, user: toUserRef(row.user), role: row.role };
}

export function toProjectDto(row: ProjectRow): ProjectResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    code: row.code,
    description: row.description,
    clientId: row.clientId,
    client: row.client,
    serviceId: row.serviceId,
    service: row.service,
    templateId: row.templateId,
    managerId: row.managerId,
    manager: toUserRef(row.manager),
    status: row.status,
    priority: row.priority,
    startDate: isoOrNull(row.startDate),
    dueDate: isoOrNull(row.dueDate),
    completedAt: isoOrNull(row.completedAt),
    budget: decimalToString(row.budget),
    progressPercent: row.progressPercent,
    isClientVisible: row.isClientVisible,
    riskLevel: row.riskLevel,
    riskComputedAt: isoOrNull(row.riskComputedAt),
    members: row.members.map(toProjectMemberDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toGanttDto(
  projectId: string,
  data: {
    tasks: { id: string; title: string; milestoneId: string | null; startDate: Date | null; dueDate: Date | null; status: string }[];
    milestones: { id: string; name: string; dueDate: Date | null; status: string }[];
    dependsOnByTask: Map<string, string[]>;
  },
): GanttResponseDto {
  return {
    projectId,
    milestones: data.milestones.map((m) => ({ id: m.id, name: m.name, dueDate: isoOrNull(m.dueDate), status: m.status })),
    tasks: data.tasks.map((t) => ({
      id: t.id,
      title: t.title,
      milestoneId: t.milestoneId,
      startDate: isoOrNull(t.startDate),
      dueDate: isoOrNull(t.dueDate),
      status: t.status,
      dependsOn: data.dependsOnByTask.get(t.id) ?? [],
    })),
  };
}

export function toCalendarDto(
  projectId: string,
  month: string,
  data: {
    tasks: { id: string; title: string; dueDate: Date | null; status: string }[];
    milestones: { id: string; name: string; dueDate: Date | null; status: string }[];
  },
): CalendarResponseDto {
  const items = [
    ...data.tasks.filter((t) => t.dueDate).map((t) => ({ id: t.id, type: 'task' as const, title: t.title, date: isoOrNull(t.dueDate) as string, status: t.status })),
    ...data.milestones.filter((m) => m.dueDate).map((m) => ({ id: m.id, type: 'milestone' as const, title: m.name, date: isoOrNull(m.dueDate) as string, status: m.status })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return { projectId, month, items };
}

export function toWeeklyUpdateDraftDto(row: WeeklyUpdateDraftRow): WeeklyUpdateDraftResponseDto {
  return {
    id: row.id,
    projectId: row.projectId,
    content: row.content,
    generatedAt: row.generatedAt.toISOString(),
    approvedAt: isoOrNull(row.approvedAt),
    approvedById: row.approvedById,
    sentAt: isoOrNull(row.sentAt),
    channel: row.channel,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toMilestoneDto(row: MilestoneRow): MilestoneResponseDto {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    description: row.description,
    status: row.status,
    position: row.position,
    dueDate: isoOrNull(row.dueDate),
    completedAt: isoOrNull(row.completedAt),
    amount: decimalToString(row.amount),
    approvalStatus: row.approvalStatus,
    approvedAt: isoOrNull(row.approvedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
