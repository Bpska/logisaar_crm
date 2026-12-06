import { decimalToString, isoOrNull, toUserRef } from '../../common/mapping/serialize';
import { parseChecklist } from './checklist';
import type { TaskCommentResponseDto, TaskResponseDto } from './dto/task.dto';
import type { TaskCommentRow, TaskRow } from './tasks.repository';

export function toTaskDto(row: TaskRow): TaskResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    projectId: row.projectId,
    project: row.project,
    milestoneId: row.milestoneId,
    parentTaskId: row.parentTaskId,
    assigneeId: row.assigneeId,
    assignee: toUserRef(row.assignee),
    createdById: row.createdById,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    startDate: isoOrNull(row.startDate),
    dueDate: isoOrNull(row.dueDate),
    completedAt: isoOrNull(row.completedAt),
    estimateHours: decimalToString(row.estimateHours),
    checklist: parseChecklist(row.checklist),
    labels: row.labels,
    position: row.position,
    isClientVisible: row.isClientVisible,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toTaskCommentDto(row: TaskCommentRow): TaskCommentResponseDto {
  return {
    id: row.id,
    taskId: row.taskId,
    body: row.body,
    mentions: row.mentions,
    author: toUserRef(row.author),
    editedAt: isoOrNull(row.editedAt),
    createdAt: row.createdAt.toISOString(),
  };
}
