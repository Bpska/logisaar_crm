import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { PaginatedResponse, UserRef } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { money } from '../../common/mapping/money';
import { toUserRef } from '../../common/mapping/serialize';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ProjectsRepository } from '../projects/projects.repository';
import { TasksRepository } from '../tasks/tasks.repository';
import { UsersRepository } from '../users/users.repository';
import type {
  CreateTimeEntryDto,
  ListTimeEntriesQueryDto,
  StartTimerDto,
  TimeEntryResponseDto,
  TimeEntryTotalsResponseDto,
  UpdateTimeEntryDto,
} from './dto/time-entry.dto';
import { resolveDuration, summariseRateGroups } from './time-entries.calc';
import { toTimeEntryDto } from './time-entries.mapper';
import type { TimeEntryRow } from './time-entries.repository';
import { TIME_ENTRY_SEARCH_FIELDS, TIME_ENTRY_SORTABLE, TimeEntriesRepository } from './time-entries.repository';

type FilterQuery = Pick<ListTimeEntriesQueryDto, 'q' | 'userId' | 'projectId' | 'taskId' | 'from' | 'to' | 'billable' | 'running' | 'mine'>;

/** Pure: query DTO -> Prisma where (tenant scope is added by the repository). */
export function buildTimeEntryFilters(query: FilterQuery, actorId: string): Prisma.TimeEntryWhereInput {
  const and: Prisma.TimeEntryWhereInput[] = [];
  const search = buildSearchWhere(query.q, TIME_ENTRY_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.userId) and.push({ userId: query.userId });
  if (query.mine) and.push({ userId: actorId });
  if (query.projectId) and.push({ projectId: query.projectId });
  if (query.taskId) and.push({ taskId: query.taskId });
  const started = range(query.from, query.to);
  if (started) and.push({ startedAt: started });
  if (query.billable !== undefined) and.push({ billable: query.billable });
  if (query.running !== undefined) and.push({ endedAt: query.running ? null : { not: null } });
  return and.length ? { AND: and } : {};
}

/** Managing other people's time needs `users:manage` (owner / admin / manager). */
function canManageOthers(user: RequestUser): boolean {
  return user.permissions.includes('users:manage');
}

@Injectable()
export class TimeEntriesService {
  constructor(
    private readonly entries: TimeEntriesRepository,
    private readonly projects: ProjectsRepository,
    private readonly tasks: TasksRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Queries -----------------------------------------------------------

  async list(user: RequestUser, query: ListTimeEntriesQueryDto): Promise<PaginatedResponse<TimeEntryResponseDto>> {
    const { rows, total } = await this.entries.findPage(user.organizationId, {
      where: buildTimeEntryFilters(query, user.id),
      ...buildListArgs(query, { sortable: TIME_ENTRY_SORTABLE, defaultSort: '-startedAt' }),
    });
    return paginate(rows.map(toTimeEntryDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<TimeEntryResponseDto> {
    return toTimeEntryDto(await this.entries.findOneOrFail(user.organizationId, id));
  }

  async totals(user: RequestUser, query: ListTimeEntriesQueryDto): Promise<TimeEntryTotalsResponseDto> {
    const raw = await this.entries.totals(user.organizationId, buildTimeEntryFilters(query, user.id));
    const sums = summariseRateGroups(raw.rateGroups);
    return {
      entryCount: raw.entryCount,
      totalMinutes: sums.totalMinutes,
      billableMinutes: sums.billableMinutes,
      billableAmountInr: sums.billableAmount.toFixed(2),
      byUser: raw.byUser.map((r) => ({ userId: r.userId, user: toUserRef(r.user) as UserRef | null, minutes: r.minutes })),
      byProject: raw.byProject,
    };
  }

  // ----- Commands ----------------------------------------------------------

  create(user: RequestUser, dto: CreateTimeEntryDto): Promise<TimeEntryResponseDto> {
    const orgId = user.organizationId;
    const userId = dto.userId ?? user.id;
    if (userId !== user.id && !canManageOthers(user)) {
      throw new ForbiddenException({ message: 'Logging time for other users requires users:manage' });
    }
    return this.tx.run(async (db) => {
      if (userId !== user.id && !(await this.users.isAssignableStaff(orgId, userId, db))) {
        throw new BadRequestException({ message: 'userId not found', details: { field: 'userId' } });
      }
      const { projectId, taskId } = await this.resolveRefs(orgId, dto.projectId, dto.taskId, db);
      const { endedAt, minutes } = resolveDuration({ startedAt: dto.startedAt, endedAt: dto.endedAt, minutes: dto.minutes });
      if (endedAt === null) await this.assertNoRunningTimer(orgId, userId, db);
      const row = await this.entries.create(
        orgId,
        {
          userId,
          projectId,
          taskId,
          description: dto.description ?? null,
          startedAt: dto.startedAt,
          endedAt,
          minutes,
          billable: dto.billable,
          hourlyRate: money(dto.hourlyRate),
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'time_entry.create', entityType: null, entityId: row.id, after: row }, db);
      return toTimeEntryDto(row);
    });
  }

  /** Starts a running timer for the caller (one at a time). */
  startTimer(user: RequestUser, dto: StartTimerDto): Promise<TimeEntryResponseDto> {
    return this.create(user, { ...dto, startedAt: new Date() });
  }

  stopTimer(user: RequestUser, id: string): Promise<TimeEntryResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.loadOwned(user, id, db);
      if (before.endedAt) throw new ConflictException({ message: 'Timer is not running' });
      const { endedAt, minutes } = resolveDuration({ startedAt: before.startedAt, endedAt: new Date(Math.max(Date.now(), before.startedAt.getTime())) });
      const after = await this.entries.update(user.organizationId, id, { endedAt, minutes }, db);
      await this.audit.record({ actor: user, action: 'time_entry.update', entityType: null, entityId: id, before, after }, db);
      return toTimeEntryDto(after);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateTimeEntryDto): Promise<TimeEntryResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.loadOwned(user, id, db);
      const data: Prisma.TimeEntryUncheckedUpdateInput = {};

      if (dto.projectId !== undefined || dto.taskId !== undefined) {
        const refs = await this.resolveRefs(
          orgId,
          dto.projectId !== undefined ? dto.projectId : dto.taskId ? null : before.projectId,
          dto.taskId !== undefined ? dto.taskId : before.taskId,
          db,
        );
        data.projectId = refs.projectId;
        data.taskId = refs.taskId;
      }
      if (dto.description !== undefined) data.description = dto.description;
      if (dto.billable !== undefined) data.billable = dto.billable;
      if (dto.hourlyRate !== undefined) data.hourlyRate = money(dto.hourlyRate);

      if (dto.startedAt !== undefined || dto.endedAt !== undefined || dto.minutes !== undefined) {
        const startedAt = dto.startedAt ?? before.startedAt;
        const resolved = resolveDuration({
          startedAt,
          endedAt: dto.endedAt !== undefined ? dto.endedAt : dto.minutes !== undefined ? undefined : before.endedAt,
          minutes: dto.minutes,
        });
        if (resolved.endedAt === null && before.endedAt !== null) await this.assertNoRunningTimer(orgId, before.userId, db);
        data.startedAt = startedAt;
        data.endedAt = resolved.endedAt;
        data.minutes = resolved.minutes;
      }

      const after = await this.entries.update(orgId, id, data, db);
      await this.audit.record({ actor: user, action: 'time_entry.update', entityType: null, entityId: id, before, after }, db);
      return toTimeEntryDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.loadOwned(user, id, db);
      await this.entries.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'time_entry.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Internals ---------------------------------------------------------

  /** Loads an entry the caller may modify (own entries, or anyone's with users:manage). */
  private async loadOwned(user: RequestUser, id: string, db: Db): Promise<TimeEntryRow> {
    const row = await this.entries.findOneOrFail(user.organizationId, id, db);
    if (row.userId !== user.id && !canManageOthers(user)) {
      throw new ForbiddenException({ message: 'You can only modify your own time entries' });
    }
    return row;
  }

  private async assertNoRunningTimer(orgId: string, userId: string, db: Db): Promise<void> {
    const running = await this.entries.findRunning(orgId, userId, db);
    if (running) throw new ConflictException({ message: 'A timer is already running', details: { timeEntryId: running.id } });
  }

  /** Validates project / task against the org; a task implies its project. */
  private async resolveRefs(
    orgId: string,
    projectId: string | null | undefined,
    taskId: string | null | undefined,
    db: Db,
  ): Promise<{ projectId: string | null; taskId: string | null }> {
    let resolvedProject = projectId ?? null;
    if (taskId) {
      const task = await this.tasks.findOne(orgId, taskId, db);
      if (!task) throw new BadRequestException({ message: 'taskId not found', details: { field: 'taskId' } });
      if (resolvedProject && task.projectId !== resolvedProject) {
        throw new BadRequestException({ message: 'Task does not belong to the project', details: { field: 'taskId' } });
      }
      resolvedProject = task.projectId;
    }
    if (resolvedProject && !(await this.projects.exists(orgId, resolvedProject, db))) {
      throw new BadRequestException({ message: 'projectId not found', details: { field: 'projectId' } });
    }
    return { projectId: resolvedProject, taskId: taskId ?? null };
  }
}
