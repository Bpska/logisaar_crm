import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { PaginatedResponse, TaskStatus } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { taskScope, withScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { NotificationsService } from '../notifications/notifications.service';
import { MilestonesRepository, ProjectsRepository } from '../projects/projects.repository';
import { ProjectProgressService } from '../projects/projects.progress';
import { UsersRepository } from '../users/users.repository';
import { normalizeChecklist, parseChecklist } from './checklist';
import { wouldCreateCycle } from './task-dependencies';
import type {
  CreateTaskCommentDto,
  CreateTaskDto,
  ListTaskCommentsQueryDto,
  ListTasksQueryDto,
  MoveTaskDto,
  ReplaceChecklistDto,
  TaskCommentResponseDto,
  TaskDependencyResponseDto,
  TaskResponseDto,
  UpdateChecklistItemDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { assertValidPosition, planMove, positionAfter } from './tasks.position';
import { toTaskCommentDto, toTaskDto } from './tasks.mapper';
import type { TaskRow } from './tasks.repository';
import {
  TASK_COMMENT_SORTABLE,
  TASK_SEARCH_FIELDS,
  TASK_SORTABLE,
  TaskCommentsRepository,
  TaskDependenciesRepository,
  TasksRepository,
} from './tasks.repository';

export interface UpdateTaskResult {
  task: TaskResponseDto;
  /** Non-blocking warning: status moved to done while a dependency is still open. */
  incompleteDependencyWarning?: string;
}

/** Event emitted (when EventEmitterModule is present) after a task reaches `done`. */
export const TASK_COMPLETED_EVENT = 'task.completed';

/** Pure: query DTO -> Prisma where (tenant scope is added by the repository). */
export function buildTaskFilters(query: ListTasksQueryDto, actorId: string, now: Date = new Date()): Prisma.TaskWhereInput {
  const and: Prisma.TaskWhereInput[] = [];
  const search = buildSearchWhere(query.q, TASK_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status) and.push({ status: { in: query.status } });
  if (query.priority) and.push({ priority: { in: query.priority } });
  if (query.assigneeId) and.push({ assigneeId: query.assigneeId === 'unassigned' ? null : query.assigneeId });
  if (query.mine) and.push({ assigneeId: actorId });
  if (query.projectId) and.push({ projectId: query.projectId });
  if (query.milestoneId) and.push({ milestoneId: query.milestoneId });
  if (query.parentTaskId) and.push({ parentTaskId: query.parentTaskId });
  if (query.labels) and.push({ labels: { hasSome: query.labels } });
  const due = range(query.dueFrom, query.dueTo);
  if (due) and.push({ dueDate: due });
  if (query.overdue) and.push({ dueDate: { lt: now }, status: { not: 'done' } });
  return and.length ? { AND: and } : {};
}

/** Pure: `completedAt` bookkeeping for a status transition (empty object = untouched). */
export function completionFields(prev: TaskStatus | null, next: TaskStatus | undefined, now: Date): { completedAt?: Date | null } {
  if (next === undefined || next === prev) return {};
  if (next === 'done') return { completedAt: now };
  return prev === 'done' ? { completedAt: null } : {};
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly tasks: TasksRepository,
    private readonly comments: TaskCommentsRepository,
    private readonly dependencies: TaskDependenciesRepository,
    private readonly projects: ProjectsRepository,
    private readonly milestones: MilestonesRepository,
    private readonly users: UsersRepository,
    private readonly progress: ProjectProgressService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly tx: TransactionService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  // ----- Queries -----------------------------------------------------------

  async list(user: RequestUser, query: ListTasksQueryDto): Promise<PaginatedResponse<TaskResponseDto>> {
    const { rows, total } = await this.tasks.findPage(user.organizationId, {
      where: withScope(buildTaskFilters(query, user.id), taskScope(user)),
      ...buildListArgs(query, { sortable: TASK_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toTaskDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<TaskResponseDto> {
    return toTaskDto(await this.loadScoped(user, id));
  }

  /** Tenant + record-level scoped load (developers: assigned / project-member tasks only). */
  private loadScoped(user: RequestUser, id: string, db?: Db): Promise<TaskRow> {
    const scope = taskScope(user);
    return scope ? this.tasks.findOneOrFail(user.organizationId, id, db, scope) : this.tasks.findOneOrFail(user.organizationId, id, db);
  }

  // ----- Commands ----------------------------------------------------------

  async create(user: RequestUser, dto: CreateTaskDto): Promise<TaskResponseDto> {
    const orgId = user.organizationId;
    const task = await this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, null, db);
      const status = dto.status ?? 'todo';
      const projectId = dto.projectId ?? null;
      const position =
        dto.position !== undefined
          ? assertValidPosition(dto.position)
          : positionAfter(await this.tasks.maxPosition(orgId, projectId, status, db));
      const created = await this.tasks.create(
        orgId,
        {
          title: dto.title.trim(),
          description: dto.description ?? null,
          projectId,
          milestoneId: dto.milestoneId ?? null,
          parentTaskId: dto.parentTaskId ?? null,
          assigneeId: dto.assigneeId ?? null,
          createdById: user.id,
          status,
          priority: dto.priority,
          startDate: dto.startDate ?? null,
          dueDate: dto.dueDate ?? null,
          completedAt: status === 'done' ? new Date() : null,
          estimateHours: dto.estimateHours ?? null,
          checklist: normalizeChecklist(dto.checklist) as unknown as Prisma.InputJsonValue,
          labels: dto.labels ?? [],
          position,
          isClientVisible: dto.isClientVisible,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'task', entityId: created.id, after: created }, db);
      if (created.projectId) await this.progress.recalculate(orgId, created.projectId, db);
      return created;
    });
    await this.afterChange(user, null, task);
    return toTaskDto(task);
  }

  update(user: RequestUser, id: string, dto: UpdateTaskDto): Promise<TaskResponseDto> {
    return this.applyChange(user, id, dto);
  }

  /** Kanban drag & drop: status + float position, rebalancing the column when gaps get tiny. */
  async move(user: RequestUser, id: string, dto: MoveTaskDto): Promise<TaskResponseDto> {
    const orgId = user.organizationId;
    const { before, after } = await this.tx.run(async (db) => {
      const prev = await this.loadScoped(user, id, db);
      if (prev.status === dto.status && prev.position === dto.position) return { before: prev, after: prev };
      const column = await this.tasks.column(orgId, prev.projectId, dto.status, db);
      const plan = planMove(column, id, dto.position);
      let next = await this.tasks.update(
        orgId,
        id,
        { status: dto.status, position: plan.position, ...completionFields(prev.status, dto.status, new Date()) },
        db,
      );
      if (plan.rebalanced) {
        await this.tasks.setPositions(orgId, plan.rebalanced, db);
        next = await this.tasks.findOneOrFail(orgId, id, db);
      }
      await this.audit.record({ actor: user, action: 'update', entityType: 'task', entityId: id, before: prev, after: next }, db);
      if (prev.status !== next.status && next.projectId) await this.progress.recalculate(orgId, next.projectId, db);
      return { before: prev, after: next };
    });
    await this.afterChange(user, before, after);
    return this.withDependencyWarning(orgId, before, after);
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    const orgId = user.organizationId;
    await this.tx.run(async (db) => {
      const before = await this.tasks.findOneOrFail(orgId, id, db);
      await this.tasks.softDelete(orgId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'task', entityId: id, before }, db);
      if (before.projectId) await this.progress.recalculate(orgId, before.projectId, db);
    });
  }

  // ----- Checklist ---------------------------------------------------------

  /** Replaces the whole checklist (ids are kept when supplied). */
  replaceChecklist(user: RequestUser, id: string, dto: ReplaceChecklistDto): Promise<TaskResponseDto> {
    return this.applyChange(user, id, { checklist: dto.items });
  }

  /** Toggles / renames one checklist line. */
  async updateChecklistItem(user: RequestUser, id: string, itemId: string, dto: UpdateChecklistItemDto): Promise<TaskResponseDto> {
    const current = parseChecklist((await this.tasks.findOneOrFail(user.organizationId, id)).checklist);
    const item = current.find((i) => i.id === itemId);
    if (!item) throw new BadRequestException({ message: 'Checklist item not found', details: { itemId } });
    const items = current.map((i) => (i.id === itemId ? { ...i, ...(dto.done !== undefined ? { done: dto.done } : {}), ...(dto.text ? { text: dto.text } : {}) } : i));
    return this.applyChange(user, id, { checklist: items });
  }

  // ----- Comments ----------------------------------------------------------

  async listComments(user: RequestUser, taskId: string, query: ListTaskCommentsQueryDto): Promise<PaginatedResponse<TaskCommentResponseDto>> {
    await this.tasks.findOneOrFail(user.organizationId, taskId);
    const search = buildSearchWhere(query.q, ['body'] as const);
    const where: Prisma.TaskCommentWhereInput = search ? { AND: [{ taskId }, search] } : { taskId };
    const { rows, total } = await this.comments.findPage(user.organizationId, {
      where,
      ...buildListArgs(query, { sortable: TASK_COMMENT_SORTABLE, defaultSort: 'createdAt' }),
    });
    return paginate(rows.map(toTaskCommentDto), total, query);
  }

  async addComment(user: RequestUser, taskId: string, dto: CreateTaskCommentDto): Promise<TaskCommentResponseDto> {
    const orgId = user.organizationId;
    const { task, comment, mentions } = await this.tx.run(async (db) => {
      const parent = await this.tasks.findOneOrFail(orgId, taskId, db);
      const valid: string[] = [];
      for (const uid of new Set(dto.mentions ?? [])) {
        if (await this.users.isAssignableStaff(orgId, uid, db)) valid.push(uid);
      }
      const created = await this.comments.create(
        orgId,
        { taskId, authorId: user.id, body: dto.body.trim(), mentions: valid },
        db,
      );
      await this.audit.record(
        { actor: user, action: 'task_comment.create', entityType: null, entityId: created.id, after: created },
        db,
      );
      return { task: parent, comment: created, mentions: valid };
    });

    const link = task.projectId ? `/projects/${task.projectId}` : '/tasks';
    const notified = new Set<string>([user.id]);
    for (const uid of mentions) {
      if (notified.has(uid)) continue;
      notified.add(uid);
      await this.notify(orgId, uid, 'mention', `${user.name} mentioned you on "${task.title}"`, link, task.id, dto.body.slice(0, 200));
    }
    if (task.assigneeId && !notified.has(task.assigneeId)) {
      await this.notify(orgId, task.assigneeId, 'task_commented', `New comment on "${task.title}"`, link, task.id, dto.body.slice(0, 200));
    }
    return toTaskCommentDto(comment);
  }

  // ----- Dependencies --------------------------------------------------------

  async listDependencies(user: RequestUser, taskId: string): Promise<TaskDependencyResponseDto[]> {
    const orgId = user.organizationId;
    await this.tasks.findOneOrFail(orgId, taskId);
    const rows = await this.dependencies.dependenciesOf(orgId, taskId);
    return rows.map((r) => ({ id: r.id, taskId: r.taskId, dependsOnId: r.dependsOnId, dependsOn: r.dependsOn, createdAt: r.createdAt.toISOString() }));
  }

  /** `POST /tasks/:id/dependencies/:dependsOnId` — rejects self-dependencies and cycles. */
  async addDependency(user: RequestUser, taskId: string, dependsOnId: string): Promise<TaskDependencyResponseDto> {
    const orgId = user.organizationId;
    const row = await this.tx.run(async (db) => {
      await this.tasks.findOneOrFail(orgId, taskId, db);
      if (!(await this.tasks.exists(orgId, dependsOnId, db))) {
        throw new BadRequestException({ message: 'dependsOnId not found', details: { field: 'dependsOnId' } });
      }
      const edges = await this.dependencies.allEdges(orgId, db);
      if (wouldCreateCycle(edges, taskId, dependsOnId)) {
        throw new BadRequestException({ message: 'This dependency would create a cycle', details: { field: 'dependsOnId' } });
      }
      const created = await this.dependencies.upsertEdge(orgId, taskId, dependsOnId, db);
      await this.audit.record({ actor: user, action: 'task.dependency_add', entityType: null, entityId: taskId, after: { dependsOnId } }, db);
      return created;
    });
    const full = await this.dependencies.dependenciesOf(orgId, taskId);
    const match = full.find((r) => r.id === row.id);
    if (!match) throw new BadRequestException({ message: 'dependsOnId not found', details: { field: 'dependsOnId' } });
    return { id: match.id, taskId: match.taskId, dependsOnId: match.dependsOnId, dependsOn: match.dependsOn, createdAt: match.createdAt.toISOString() };
  }

  async removeDependency(user: RequestUser, taskId: string, dependsOnId: string): Promise<void> {
    const orgId = user.organizationId;
    await this.tx.run(async (db) => {
      await this.tasks.findOneOrFail(orgId, taskId, db);
      const removed = await this.dependencies.softDeleteByPair(orgId, taskId, dependsOnId, db);
      if (removed) {
        await this.audit.record({ actor: user, action: 'task.dependency_remove', entityType: null, entityId: taskId, before: { dependsOnId } }, db);
      }
    });
  }

  /** Titles of this task's dependencies that are not yet `done` (empty when none, or no dependencies). */
  private async incompleteDependencyTitles(orgId: string, taskId: string, db?: Db): Promise<string[]> {
    const rows = await this.dependencies.dependenciesOf(orgId, taskId, db);
    return rows.filter((r) => r.dependsOn.status !== 'done').map((r) => r.dependsOn.title);
  }

  /** Attaches a non-blocking warning when the task just moved to `done` with open dependencies. */
  private async withDependencyWarning(orgId: string, before: TaskRow, after: TaskRow): Promise<TaskResponseDto> {
    const dto = toTaskDto(after);
    if (after.status === 'done' && before.status !== 'done') {
      const incomplete = await this.incompleteDependencyTitles(orgId, after.id);
      if (incomplete.length > 0) dto.incompleteDependencies = incomplete;
    }
    return dto;
  }

  // ----- Internals ---------------------------------------------------------

  /** Single write path for PATCH / checklist: validates refs, handles status, project & assignee side effects. */
  private async applyChange(user: RequestUser, id: string, dto: UpdateTaskDto): Promise<TaskResponseDto> {
    const orgId = user.organizationId;
    const { before, after } = await this.tx.run(async (db) => {
      const prev = await this.loadScoped(user, id, db);
      await this.assertRefs(orgId, dto, prev, db);

      const data: Prisma.TaskUncheckedUpdateInput = {
        ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.projectId !== undefined ? { projectId: dto.projectId } : {}),
        ...(dto.milestoneId !== undefined ? { milestoneId: dto.milestoneId } : {}),
        ...(dto.parentTaskId !== undefined ? { parentTaskId: dto.parentTaskId } : {}),
        ...(dto.assigneeId !== undefined ? { assigneeId: dto.assigneeId } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.startDate !== undefined ? { startDate: dto.startDate } : {}),
        ...(dto.dueDate !== undefined ? { dueDate: dto.dueDate } : {}),
        ...(dto.estimateHours !== undefined ? { estimateHours: dto.estimateHours } : {}),
        ...(dto.labels !== undefined ? { labels: dto.labels } : {}),
        ...(dto.isClientVisible !== undefined ? { isClientVisible: dto.isClientVisible } : {}),
        ...(dto.checklist !== undefined ? { checklist: normalizeChecklist(dto.checklist) as unknown as Prisma.InputJsonValue } : {}),
        ...completionFields(prev.status, dto.status, new Date()),
      };
      const projectChanged = dto.projectId !== undefined && dto.projectId !== prev.projectId;
      if (projectChanged && dto.milestoneId === undefined) data.milestoneId = null; // milestones belong to one project
      const statusChanged = dto.status !== undefined && dto.status !== prev.status;
      if (dto.position !== undefined) data.position = assertValidPosition(dto.position);
      else if (projectChanged || statusChanged) {
        const destProject = dto.projectId !== undefined ? dto.projectId : prev.projectId;
        data.position = positionAfter(await this.tasks.maxPosition(orgId, destProject, dto.status ?? prev.status, db));
      }

      const next = await this.tasks.update(orgId, id, data, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'task', entityId: id, before: prev, after: next }, db);
      if (statusChanged || projectChanged) {
        if (prev.projectId && prev.projectId !== next.projectId) await this.progress.recalculate(orgId, prev.projectId, db);
        if (next.projectId) await this.progress.recalculate(orgId, next.projectId, db);
      }
      return { before: prev, after: next };
    });
    await this.afterChange(user, before, after);
    return this.withDependencyWarning(orgId, before, after);
  }

  /** Post-commit side effects: assignee notification + `task.completed` event. */
  private async afterChange(user: RequestUser, before: TaskRow | null, after: TaskRow): Promise<void> {
    if (after.assigneeId && after.assigneeId !== before?.assigneeId && after.assigneeId !== user.id) {
      await this.notify(
        after.organizationId,
        after.assigneeId,
        'task_assigned',
        `Task assigned to you: ${after.title}`,
        after.projectId ? `/projects/${after.projectId}` : '/tasks',
        after.id,
      );
    }
    if (after.status === 'done' && before?.status !== 'done') {
      this.events?.emit(TASK_COMPLETED_EVENT, {
        organizationId: after.organizationId,
        entityType: 'task',
        entityId: after.id,
        actorId: user.id,
        entity: toTaskDto(after),
      });
    }
  }

  private async notify(
    organizationId: string,
    userId: string,
    type: 'task_assigned' | 'task_commented' | 'mention',
    title: string,
    link: string,
    taskId: string,
    body?: string,
  ): Promise<void> {
    try {
      await this.notifications.create({ organizationId, userId, type, title, body, link, entityType: 'task', entityId: taskId });
    } catch (e) {
      this.logger.warn(`Failed to notify ${userId}: ${(e as Error).message}`);
    }
  }

  /** Validates every foreign key of a create/update against the caller's organization. */
  private async assertRefs(orgId: string, dto: UpdateTaskDto, existing: TaskRow | null, db: Db): Promise<void> {
    const bad = (field: string): never => {
      throw new BadRequestException({ message: `${field} not found`, details: { field } });
    };
    if (dto.projectId && !(await this.projects.exists(orgId, dto.projectId, db))) bad('projectId');
    if (dto.assigneeId && !(await this.users.isAssignableStaff(orgId, dto.assigneeId, db))) bad('assigneeId');
    if (dto.milestoneId) {
      const projectId = dto.projectId !== undefined ? dto.projectId : (existing?.projectId ?? null);
      const found = projectId ? await this.milestones.findFirst(orgId, { id: dto.milestoneId, projectId }, db) : null;
      if (!found) bad('milestoneId');
    }
    if (dto.parentTaskId) {
      if (existing && dto.parentTaskId === existing.id) bad('parentTaskId');
      if (!(await this.tasks.exists(orgId, dto.parentTaskId, db))) bad('parentTaskId');
      if (existing && (await this.tasks.ancestorIds(orgId, dto.parentTaskId, db)).includes(existing.id)) {
        throw new BadRequestException({ message: 'parentTaskId would create a cycle', details: { field: 'parentTaskId' } });
      }
    }
  }
}
