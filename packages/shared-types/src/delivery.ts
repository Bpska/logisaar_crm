/**
 * Delivery-domain API contracts: tasks, time entries, onboarding, files,
 * reports and audit logs. Dates are ISO strings, money is a decimal string.
 * Re-exported from index.ts.
 */
import type { OnboardingStage, TaskPriority, TaskStatus, UserRef } from './index';

export const ONBOARDING_ITEM_STATUSES = ['pending', 'in_progress', 'completed', 'skipped'] as const;
export type OnboardingItemStatus = (typeof ONBOARDING_ITEM_STATUSES)[number];

export interface ChecklistItemDto {
  id: string;
  text: string;
  done: boolean;
}

export interface TaskDto {
  id: string;
  organizationId: string;
  projectId: string | null;
  project: { id: string; name: string } | null;
  milestoneId: string | null;
  parentTaskId: string | null;
  assigneeId: string | null;
  assignee: UserRef | null;
  createdById: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  estimateHours: string | null;
  checklist: ChecklistItemDto[];
  labels: string[];
  position: number;
  isClientVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskCommentDto {
  id: string;
  taskId: string;
  body: string;
  mentions: string[];
  author: UserRef | null;
  editedAt: string | null;
  createdAt: string;
}

export interface TimeEntryDto {
  id: string;
  userId: string;
  user: UserRef | null;
  projectId: string | null;
  project: { id: string; name: string } | null;
  taskId: string | null;
  task: { id: string; title: string } | null;
  description: string | null;
  startedAt: string;
  endedAt: string | null;
  minutes: number;
  running: boolean;
  billable: boolean;
  hourlyRate: string | null;
  amountInr: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TimeEntryTotalsDto {
  entryCount: number;
  totalMinutes: number;
  billableMinutes: number;
  billableAmountInr: string;
  byUser: { userId: string; user: UserRef | null; minutes: number }[];
  byProject: { projectId: string | null; projectName: string | null; minutes: number }[];
}

export interface OnboardingItemDto {
  id: string;
  title: string;
  description: string | null;
  status: OnboardingItemStatus;
  position: number;
  isRequired: boolean;
  requiresClientInput: boolean;
  assigneeId: string | null;
  dueDate: string | null;
  completedAt: string | null;
  notes: string | null;
}

export interface OnboardingChecklistDto {
  id: string;
  clientId: string;
  projectId: string | null;
  templateId: string | null;
  name: string;
  stage: OnboardingStage;
  progressPercent: number;
  startedAt: string | null;
  completedAt: string | null;
  items: OnboardingItemDto[];
}

export interface OnboardingTemplateItemDto {
  id: string;
  title: string;
  description: string | null;
  position: number;
  isRequired: boolean;
  requiresClientInput: boolean;
  dueOffsetDays: number;
}

export interface OnboardingTemplateDto {
  id: string;
  name: string;
  description: string | null;
  serviceId: string | null;
  isDefault: boolean;
  items: OnboardingTemplateItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface FileDto {
  id: string;
  /** Original file name shown to users. */
  name: string;
  mimeType: string;
  size: number;
  /** Directly fetchable (presigned / signed) download link. */
  url: string;
  entityType: string;
  entityId: string;
  folder: string | null;
  isClientVisible: boolean;
  uploadedBy: UserRef | null;
  createdAt: string;
}

export interface DashboardDto {
  kpis: {
    openLeads: number;
    wonThisMonthInr: string;
    activeProjects: number;
    overdueTasks: number;
    outstandingInvoicesInr: string;
  };
  leadsBySource: { source: string; count: number }[];
  pipelineByStage: { stage: string; valueInr: string; count: number }[];
  revenueLast6Months: { month: string; amountInr: string }[];
  myTasks: TaskDto[];
}

export interface AuditLogDto {
  id: string;
  actorId: string | null;
  actor: UserRef | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}
