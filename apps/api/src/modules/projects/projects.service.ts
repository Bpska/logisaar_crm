import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { money } from '../../common/mapping/money';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { projectScope, withScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { AiAssistantService } from '../ai/ai-assistant.service';
import { EmailService } from '../email/email.service';
import { ServicesRepository } from '../services/services.repository';
import { normalizeChecklist, parseChecklist } from '../tasks/checklist';
import { parseMilestoneBlueprints } from '../templates/templates.mapper';
import { ProjectTemplatesRepository } from '../templates/templates.repository';
import { UsersRepository } from '../users/users.repository';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { monthRange } from './calendar-month';
import type {
  AddProjectMemberDto,
  CalendarResponseDto,
  CreateMilestoneDto,
  CreateProjectDto,
  CreateProjectFromTemplateDto,
  FromTemplateResponseDto,
  GanttResponseDto,
  ListCalendarQueryDto,
  ListMilestonesQueryDto,
  ListProjectsQueryDto,
  MilestoneResponseDto,
  ProjectMemberResponseDto,
  ProjectResponseDto,
  SendWeeklyUpdateDto,
  UpdateMilestoneDto,
  UpdateProjectDto,
  WeeklyUpdateDraftResponseDto,
} from './dto/project.dto';
import { toCalendarDto, toGanttDto, toMilestoneDto, toProjectDto, toProjectMemberDto, toWeeklyUpdateDraftDto } from './projects.mapper';
import { ProjectProgressService } from './projects.progress';
import {
  MILESTONE_SEARCH_FIELDS,
  MILESTONE_SORTABLE,
  MilestonesRepository,
  PROJECT_SEARCH_FIELDS,
  PROJECT_SORTABLE,
  ProjectMembersRepository,
  ProjectsRepository,
  WeeklyUpdateDraftsRepository,
} from './projects.repository';
import { ProjectRiskService } from './projects.risk';

export function buildProjectFilters(query: ListProjectsQueryDto, now: Date = new Date()): Prisma.ProjectWhereInput {
  const and: Prisma.ProjectWhereInput[] = [];
  const search = buildSearchWhere(query.q, PROJECT_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.serviceId) and.push({ serviceId: query.serviceId });
  if (query.managerId) and.push({ managerId: query.managerId });
  if (query.memberId) and.push({ members: { some: { userId: query.memberId, deletedAt: null } } });
  if (query.status) and.push({ status: { in: query.status } });
  if (query.priority) and.push({ priority: { in: query.priority } });
  const due = range(query.dueFrom, query.dueTo);
  if (due) and.push({ dueDate: due });
  if (query.overdue) and.push({ dueDate: { lt: now }, status: { notIn: ['completed', 'cancelled'] } });
  return and.length ? { AND: and } : {};
}

export function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly projects: ProjectsRepository,
    private readonly milestones: MilestonesRepository,
    private readonly members: ProjectMembersRepository,
    private readonly templates: ProjectTemplatesRepository,
    private readonly clients: ClientsRepository,
    private readonly services: ServicesRepository,
    private readonly users: UsersRepository,
    private readonly contacts: ContactsRepository,
    private readonly progress: ProjectProgressService,
    private readonly risk: ProjectRiskService,
    private readonly weeklyUpdates: WeeklyUpdateDraftsRepository,
    private readonly ai: AiAssistantService,
    private readonly email: EmailService,
    private readonly whatsapp: WhatsappService,
    private readonly audit: AuditService,
    private readonly activityLog: ActivityLogService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Projects ----------------------------------------------------------

  async list(user: RequestUser, query: ListProjectsQueryDto): Promise<PaginatedResponse<ProjectResponseDto>> {
    const { rows, total } = await this.projects.findPage(user.organizationId, {
      where: withScope(buildProjectFilters(query), projectScope(user)),
      ...buildListArgs(query, { sortable: PROJECT_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toProjectDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ProjectResponseDto> {
    const scope = projectScope(user);
    return toProjectDto(await (scope ? this.projects.findOneOrFail(user.organizationId, id, undefined, scope) : this.projects.findOneOrFail(user.organizationId, id)));
  }

  create(user: RequestUser, dto: CreateProjectDto): Promise<ProjectResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const { memberIds, budget, ...rest } = dto;
      const created = await this.projects.create(
        orgId,
        { ...rest, budget: money(budget), completedAt: rest.status === 'completed' ? new Date() : null },
        db,
      );
      await this.syncMembers(orgId, created.id, created.managerId, memberIds ?? [], db);
      const full = await this.projects.findOneOrFail(orgId, created.id, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'project', entityId: created.id, after: full }, db);
      await this.activityLog.log(
        { actor: user, organizationId: orgId, entityType: 'client', entityId: full.clientId, action: 'project.created', description: `Project ${full.name} created`, metadata: { projectId: full.id } },
        db,
      );
      return toProjectDto(full);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateProjectDto): Promise<ProjectResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const scope = projectScope(user);
      const before = await (scope ? this.projects.findOneOrFail(orgId, id, db, scope) : this.projects.findOneOrFail(orgId, id, db));
      await this.assertRefs(orgId, dto, db);
      const { budget, ...rest } = dto;
      const data: Prisma.ProjectUncheckedUpdateInput = { ...rest, budget: money(budget) };
      if (dto.status && dto.status !== before.status) {
        data.completedAt = dto.status === 'completed' ? new Date() : null;
      }
      await this.projects.update(orgId, id, data, db);
      if (dto.managerId && dto.managerId !== before.managerId) await this.members.addOrRestore(orgId, id, dto.managerId, 'manager', db);
      const after = await this.projects.findOneOrFail(orgId, id, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'project', entityId: id, before, after }, db);
      return toProjectDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.projects.findOneOrFail(user.organizationId, id, db);
      await this.projects.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'project', entityId: id, before }, db);
    });
  }

  /** Forces a progress recalculation (tasks + milestones) and returns the project. */
  recalculateProgress(user: RequestUser, id: string): Promise<ProjectResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.projects.findOneOrFail(orgId, id, db);
      await this.progress.recalculate(orgId, id, db);
      const after = await this.projects.findOneOrFail(orgId, id, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'project', entityId: id, before, after }, db);
      return toProjectDto(after);
    });
  }

  /**
   * One transaction: project + members + milestones from the template blueprint
   * (due = start + offsetDays) + one task per template task (due = start + dueOffsetDays,
   * attached to the milestone with the same name, created on demand).
   */
  createFromTemplate(user: RequestUser, dto: CreateProjectFromTemplateDto): Promise<FromTemplateResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const template = await this.templates.findOneOrFail(orgId, dto.templateId, db);
      if (!template.isActive) throw new BadRequestException({ message: 'Template is inactive', details: { field: 'templateId' } });
      const serviceId = dto.serviceId === undefined ? template.serviceId : dto.serviceId;
      await this.assertRefs(orgId, { ...dto, serviceId }, db);
      if (dto.taskAssigneeId) await this.assertStaff(orgId, dto.taskAssigneeId, 'taskAssigneeId', db);

      const start = dto.startDate ?? new Date();
      const { memberIds, budget, templateId, taskAssigneeId, ...rest } = dto;
      void taskAssigneeId;
      const created = await this.projects.create(
        orgId,
        {
          ...rest,
          serviceId,
          templateId,
          budget: money(budget),
          startDate: start,
          dueDate: dto.dueDate ?? (template.durationDays ? addDays(start, template.durationDays) : null),
          description: dto.description ?? template.description,
          completedAt: rest.status === 'completed' ? new Date() : null,
        },
        db,
      );
      await this.syncMembers(orgId, created.id, created.managerId, memberIds ?? [], db);

      const milestoneIds = new Map<string, string>();
      let position = 0;
      const ensureMilestone = async (name: string, offsetDays: number): Promise<string> => {
        const existing = milestoneIds.get(name);
        if (existing) return existing;
        const row = await this.milestones.create(orgId, { projectId: created.id, name, position: position++, dueDate: addDays(start, offsetDays) }, db);
        milestoneIds.set(name, row.id);
        return row.id;
      };
      for (const bp of parseMilestoneBlueprints(template.milestones)) await ensureMilestone(bp.name, bp.offsetDays);

      const rows = [];
      for (const [index, t] of template.templateTasks.entries()) {
        const milestoneId = t.milestoneName ? await ensureMilestone(t.milestoneName, t.dueOffsetDays) : null;
        rows.push({
          milestoneId,
          title: t.title,
          description: t.description,
          priority: t.priority,
          estimateHours: t.estimateHours,
          dueDate: addDays(start, t.dueOffsetDays),
          checklist: normalizeChecklist(parseChecklist(t.checklist).map((c) => ({ text: c.text, done: false }))) as unknown as Prisma.InputJsonValue,
          labels: t.labels,
          position: (index + 1) * 1000,
        });
      }
      const taskCount = await this.projects.createTasks(orgId, created.id, user.id, rows, db);
      if (dto.taskAssigneeId) {
        await db.task.updateMany({ where: { organizationId: orgId, projectId: created.id, deletedAt: null }, data: { assigneeId: dto.taskAssigneeId } });
      }
      await this.progress.recalculate(orgId, created.id, db);

      const full = await this.projects.findOneOrFail(orgId, created.id, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'project', entityId: created.id, after: full }, db);
      await this.activityLog.log(
        { actor: user, organizationId: orgId, entityType: 'client', entityId: full.clientId, action: 'project.created', description: `Project ${full.name} created from template ${template.name}`, metadata: { projectId: full.id, templateId } },
        db,
      );
      return { project: toProjectDto(full), milestoneCount: milestoneIds.size, taskCount };
    });
  }

  /** Forces a risk-level recalculation (daysUntilDue vs. progress-vs-plan) and returns the project. */
  recalculateRisk(user: RequestUser, id: string): Promise<ProjectResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.projects.findOneOrFail(orgId, id, db);
      await this.risk.recalculate(orgId, id, db);
      const after = await this.projects.findOneOrFail(orgId, id, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'project', entityId: id, before, after }, db);
      return toProjectDto(after);
    });
  }

  // ----- Views (Gantt / calendar) -------------------------------------------

  async gantt(user: RequestUser, projectId: string): Promise<GanttResponseDto> {
    const orgId = user.organizationId;
    await this.projects.findOneOrFail(orgId, projectId);
    const data = await this.projects.ganttData(orgId, projectId);
    return toGanttDto(projectId, data);
  }

  async calendar(user: RequestUser, projectId: string, query: ListCalendarQueryDto): Promise<CalendarResponseDto> {
    const orgId = user.organizationId;
    await this.projects.findOneOrFail(orgId, projectId);
    const { from, to, label } = monthRange(query.month);
    const data = await this.projects.calendarData(orgId, projectId, from, to);
    return toCalendarDto(projectId, label, data);
  }

  // ----- Weekly update (AI-drafted, human approved) -------------------------

  async draftWeeklyUpdate(user: RequestUser, projectId: string): Promise<WeeklyUpdateDraftResponseDto> {
    const orgId = user.organizationId;
    const project = await this.projects.findOneOrFail(orgId, projectId);
    const [{ milestones }, taskCounts] = await Promise.all([
      this.projects.ganttData(orgId, projectId),
      this.projects.progressInputs(orgId, projectId),
    ]);
    const completedMilestones = milestones.filter((m) => m.status === 'completed').map((m) => m.name);
    const upcomingMilestones = milestones.filter((m) => m.status !== 'completed').map((m) => m.name);
    const content = await this.ai.generateWeeklyUpdate(orgId, user.id, {
      projectName: project.name,
      clientName: project.client.name,
      progressPercent: project.progressPercent,
      completedMilestones,
      upcomingMilestones,
      completedTasksCount: taskCounts.tasksDone,
      openTasksCount: taskCounts.tasksTotal - taskCounts.tasksDone,
      riskLevel: project.riskLevel,
      nextSteps: upcomingMilestones.slice(0, 3),
    });
    const draft = await this.weeklyUpdates.create(orgId, { projectId, content }, undefined);
    await this.audit.record({ actor: user, action: 'create', entityType: 'weekly_update_draft', entityId: draft.id, after: draft });
    return toWeeklyUpdateDraftDto(draft);
  }

  async listWeeklyUpdates(user: RequestUser, projectId: string): Promise<WeeklyUpdateDraftResponseDto[]> {
    const orgId = user.organizationId;
    await this.projects.findOneOrFail(orgId, projectId);
    const rows = await this.weeklyUpdates.findMany(orgId, { where: { projectId }, orderBy: { createdAt: 'desc' } });
    return rows.map(toWeeklyUpdateDraftDto);
  }

  async approveWeeklyUpdate(user: RequestUser, projectId: string, draftId: string): Promise<WeeklyUpdateDraftResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.requireWeeklyUpdate(orgId, projectId, draftId, db);
      const after = await this.weeklyUpdates.update(orgId, draftId, { approvedAt: new Date(), approvedById: user.id }, db);
      await this.audit.record({ actor: user, action: 'weekly_update_draft.approve', entityType: 'weekly_update_draft', entityId: draftId, before, after }, db);
      return toWeeklyUpdateDraftDto(after);
    });
  }

  /** Sends an already-approved draft by email, WhatsApp or both; this IS the "Send progress update" action. */
  async sendWeeklyUpdate(user: RequestUser, projectId: string, draftId: string, dto: SendWeeklyUpdateDto): Promise<WeeklyUpdateDraftResponseDto> {
    const orgId = user.organizationId;
    const { draft, emailJob, waJob } = await this.tx.run(async (db) => {
      const before = await this.requireWeeklyUpdate(orgId, projectId, draftId, db);
      if (!before.approvedAt) throw new BadRequestException({ message: 'The draft must be approved before it can be sent' });
      const project = await this.projects.findOneOrFail(orgId, projectId, db);
      const ctx = { organizationId: orgId, userId: user.id };
      let emailJob: { messageId: string } | null = null;
      let waJob: Awaited<ReturnType<WhatsappService['queueWhatsapp']>>['job'] | null = null;
      if (dto.channel === 'email' || dto.channel === 'both') {
        const [contact] = await this.contacts.findMany(orgId, { where: { clientId: project.clientId, email: { not: null } }, orderBy: [{ isPrimary: 'desc' }], take: 1 }, db);
        const to = contact?.email ?? undefined;
        if (to) {
          const message = await this.email.queueEmail(ctx, { to, subject: `Weekly update: ${project.name}`, html: before.content.replace(/\n/g, '<br/>'), clientId: project.clientId }, db);
          emailJob = { messageId: message.id };
        }
      }
      if (dto.channel === 'whatsapp' || dto.channel === 'both') {
        const [contact] = await this.contacts.findMany(orgId, { where: { clientId: project.clientId, phone: { not: null } }, orderBy: [{ isPrimary: 'desc' }], take: 1 }, db);
        if (contact?.phone) {
          const { job } = await this.whatsapp.queueWhatsapp(ctx, { to: contact.phone, clientId: project.clientId, text: before.content }, db);
          waJob = job;
        }
      }
      const after = await this.weeklyUpdates.update(orgId, draftId, { sentAt: new Date(), channel: dto.channel }, db);
      await this.audit.record({ actor: user, action: 'weekly_update_draft.send', entityType: 'weekly_update_draft', entityId: draftId, before, after }, db);
      return { draft: after, emailJob, waJob };
    });
    if (emailJob) await this.email.dispatch(orgId, emailJob.messageId).catch(() => undefined);
    if (waJob) await this.whatsapp.dispatch(waJob).catch(() => undefined);
    return toWeeklyUpdateDraftDto(draft);
  }

  private async requireWeeklyUpdate(orgId: string, projectId: string, draftId: string, db: Db) {
    await this.projects.findOneOrFail(orgId, projectId, db);
    const draft = await this.weeklyUpdates.findFirst(orgId, { id: draftId, projectId }, db);
    if (!draft) throw new NotFoundException({ message: 'Weekly update draft not found', details: { id: draftId } });
    return draft;
  }

  // ----- Milestones --------------------------------------------------------

  async listMilestones(user: RequestUser, projectId: string, query: ListMilestonesQueryDto): Promise<PaginatedResponse<MilestoneResponseDto>> {
    await this.projects.findOneOrFail(user.organizationId, projectId);
    const and: Prisma.MilestoneWhereInput[] = [{ projectId }];
    const search = buildSearchWhere(query.q, MILESTONE_SEARCH_FIELDS);
    if (search) and.push(search);
    if (query.status) and.push({ status: { in: query.status } });
    const { rows, total } = await this.milestones.findPage(user.organizationId, {
      where: { AND: and },
      ...buildListArgs(query, { sortable: MILESTONE_SORTABLE, defaultSort: 'position' }),
    });
    return paginate(rows.map(toMilestoneDto), total, query);
  }

  createMilestone(user: RequestUser, projectId: string, dto: CreateMilestoneDto): Promise<MilestoneResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.projects.findOneOrFail(orgId, projectId, db);
      const { amount, ...rest } = dto;
      const created = await this.milestones.create(
        orgId,
        {
          ...rest,
          amount: money(amount),
          projectId,
          position: dto.position ?? (await this.milestones.nextPosition(orgId, projectId, db)),
          ...milestoneStatusFields(dto, undefined),
        },
        db,
      );
      await this.progress.recalculate(orgId, projectId, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'milestone', entityId: created.id, after: created }, db);
      return toMilestoneDto(created);
    });
  }

  updateMilestone(user: RequestUser, projectId: string, milestoneId: string, dto: UpdateMilestoneDto): Promise<MilestoneResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.requireMilestone(orgId, projectId, milestoneId, db);
      const { amount, ...rest } = dto;
      const after = await this.milestones.update(orgId, milestoneId, { ...rest, amount: money(amount), ...milestoneStatusFields(dto, before) }, db);
      await this.progress.recalculate(orgId, projectId, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'milestone', entityId: milestoneId, before, after }, db);
      return toMilestoneDto(after);
    });
  }

  removeMilestone(user: RequestUser, projectId: string, milestoneId: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.requireMilestone(orgId, projectId, milestoneId, db);
      const before = await this.milestones.softDelete(orgId, milestoneId, db);
      await this.progress.recalculate(orgId, projectId, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'milestone', entityId: milestoneId, before }, db);
    });
  }

  // ----- Members -----------------------------------------------------------

  async listMembers(user: RequestUser, projectId: string): Promise<ProjectMemberResponseDto[]> {
    await this.projects.findOneOrFail(user.organizationId, projectId);
    const rows = await this.members.findMany(user.organizationId, { where: { projectId }, orderBy: { createdAt: 'asc' } });
    return rows.map(toProjectMemberDto);
  }

  addMember(user: RequestUser, projectId: string, dto: AddProjectMemberDto): Promise<ProjectMemberResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.projects.findOneOrFail(orgId, projectId, db);
      await this.assertStaff(orgId, dto.userId, 'userId', db);
      const row = await this.members.addOrRestore(orgId, projectId, dto.userId, dto.role ?? null, db);
      await this.audit.record({ actor: user, action: 'project.member_add', entityType: null, entityId: projectId, after: { userId: dto.userId, role: row.role } }, db);
      return toProjectMemberDto(row);
    });
  }

  removeMember(user: RequestUser, projectId: string, userId: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const project = await this.projects.findOneOrFail(orgId, projectId, db);
      const member = await this.members.findFirst(orgId, { projectId, userId }, db);
      if (!member) throw new BadRequestException({ message: 'User is not a member of this project', details: { field: 'userId' } });
      if (project.managerId === userId) throw new BadRequestException({ message: 'The project manager cannot be removed; change the manager first', details: { field: 'userId' } });
      await this.members.softDelete(orgId, member.id, db);
      await this.audit.record({ actor: user, action: 'project.member_remove', entityType: null, entityId: projectId, before: { userId } }, db);
    });
  }

  // ----- Internals ---------------------------------------------------------

  private async requireMilestone(orgId: string, projectId: string, milestoneId: string, db: Db) {
    await this.projects.findOneOrFail(orgId, projectId, db);
    const milestone = await this.milestones.findFirst(orgId, { id: milestoneId, projectId }, db);
    if (!milestone) throw new NotFoundException({ message: 'Milestone not found', details: { id: milestoneId } });
    return milestone;
  }

  /** Manager + explicit members, de-duplicated. */
  private async syncMembers(orgId: string, projectId: string, managerId: string | null, memberIds: string[], db: Db): Promise<void> {
    if (managerId) await this.members.addOrRestore(orgId, projectId, managerId, 'manager', db);
    for (const userId of new Set(memberIds)) {
      if (userId !== managerId) await this.members.addOrRestore(orgId, projectId, userId, 'contributor', db);
    }
  }

  private async assertStaff(orgId: string, userId: string, field: string, db: Db): Promise<void> {
    if (!(await this.users.isAssignableStaff(orgId, userId, db))) {
      throw new BadRequestException({ message: `${field} must be an active staff user of this organization`, details: { field } });
    }
  }

  private async assertRefs(
    orgId: string,
    dto: { clientId?: string; serviceId?: string | null; managerId?: string | null; memberIds?: string[] },
    db: Db,
  ): Promise<void> {
    if (dto.clientId && !(await this.clients.exists(orgId, dto.clientId, db))) {
      throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
    }
    if (dto.serviceId && !(await this.services.exists(orgId, dto.serviceId, db))) {
      throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
    }
    if (dto.managerId) await this.assertStaff(orgId, dto.managerId, 'managerId', db);
    for (const id of dto.memberIds ?? []) await this.assertStaff(orgId, id, 'memberIds', db);
  }
}

/** Pure: completedAt / approvedAt bookkeeping implied by milestone status / approval changes. */
export function milestoneStatusFields(
  dto: { status?: string; approvalStatus?: string },
  before: { status: string; approvalStatus: string } | undefined,
  now: Date = new Date(),
): { completedAt?: Date | null; approvedAt?: Date | null } {
  const out: { completedAt?: Date | null; approvedAt?: Date | null } = {};
  if (dto.status !== undefined && dto.status !== before?.status) out.completedAt = dto.status === 'completed' ? now : null;
  if (dto.approvalStatus !== undefined && dto.approvalStatus !== before?.approvalStatus) out.approvedAt = dto.approvalStatus === 'approved' ? now : null;
  return out;
}
