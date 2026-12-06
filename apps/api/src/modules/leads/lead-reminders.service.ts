import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { leadScope, withScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersRepository } from '../users/users.repository';
import type { CreateReminderDto, ListOverdueLeadsQueryDto, ListRemindersQueryDto, ReminderResponseDto, UpdateReminderDto } from './dto/lead-capture.dto';
import type { LeadResponseDto } from './dto/lead-response.dto';
import { toReminderDto } from './lead-capture.mapper';
import { LeadRemindersRepository, REMINDER_SORTABLE } from './lead-capture.repository';
import { toLeadDto } from './leads.mapper';
import { LEAD_SORTABLE, LeadsRepository } from './leads.repository';

export const LEAD_OVERDUE_EVENT = 'lead.overdue';

/** Pure: "overdue lead" filter = open lead whose next follow-up is in the past. */
export function overdueLeadWhere(now: Date): Prisma.LeadWhereInput {
  return { status: { notIn: ['won', 'lost'] }, nextFollowUpAt: { lt: now } };
}

/**
 * Follow-up reminders. leads.next_follow_up_at mirrors the earliest pending reminder so list
 * sorting/filtering stays a single indexed column. `flagOverdue()` is the periodic job.
 */
@Injectable()
export class LeadRemindersService {
  private readonly logger = new Logger(LeadRemindersService.name);

  constructor(
    private readonly reminders: LeadRemindersRepository,
    private readonly leads: LeadsRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly tx: TransactionService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async list(user: RequestUser, leadId: string, query: ListRemindersQueryDto): Promise<PaginatedResponse<ReminderResponseDto>> {
    await this.leads.findOneOrFail(user.organizationId, leadId, undefined, leadScope(user));
    const where: Prisma.LeadReminderWhereInput = { leadId, ...(query.status ? { status: { in: query.status } } : {}) };
    const { rows, total } = await this.reminders.findPage(user.organizationId, { where, ...buildListArgs(query, { sortable: REMINDER_SORTABLE, defaultSort: 'dueAt' }) });
    const now = new Date();
    return paginate(rows.map((r) => toReminderDto(r, now)), total, query);
  }

  create(user: RequestUser, leadId: string, dto: CreateReminderDto): Promise<ReminderResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const lead = await this.leads.findOneOrFail(orgId, leadId, db, leadScope(user));
      if (dto.userId && !(await this.users.isAssignableStaff(orgId, dto.userId, db))) {
        throw new BadRequestException({ message: 'userId must be an active staff user', details: { field: 'userId' } });
      }
      const row = await this.reminders.create(
        orgId,
        { leadId, title: dto.title.trim(), note: dto.note ?? null, dueAt: dto.dueAt, userId: dto.userId ?? lead.ownerId ?? user.id, createdById: user.id },
        db,
      );
      await this.syncNextFollowUp(orgId, leadId, db);
      await this.audit.record({ actor: user, action: 'reminder.create', entityType: 'lead', entityId: leadId, after: row }, db);
      return toReminderDto(row);
    });
  }

  update(user: RequestUser, leadId: string, id: string, dto: UpdateReminderDto): Promise<ReminderResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.leads.findOneOrFail(orgId, leadId, db, leadScope(user));
      const before = await this.reminders.findOneOrFail(orgId, id, db, { leadId });
      if (dto.userId && !(await this.users.isAssignableStaff(orgId, dto.userId, db))) {
        throw new BadRequestException({ message: 'userId must be an active staff user', details: { field: 'userId' } });
      }
      const statusChanged = dto.status !== undefined && dto.status !== before.status;
      const after = await this.reminders.update(
        orgId,
        id,
        {
          title: dto.title?.trim(),
          note: dto.note,
          dueAt: dto.dueAt,
          userId: dto.userId,
          status: dto.status,
          ...(statusChanged ? { completedAt: dto.status === 'done' ? new Date() : null } : {}),
          // Re-arm the overdue alert when the due date moves.
          ...(dto.dueAt && dto.dueAt.getTime() !== before.dueAt.getTime() ? { overdueNotifiedAt: null } : {}),
        },
        db,
      );
      await this.syncNextFollowUp(orgId, leadId, db);
      await this.audit.record({ actor: user, action: 'reminder.update', entityType: 'lead', entityId: leadId, before, after }, db);
      return toReminderDto(after);
    });
  }

  async remove(user: RequestUser, leadId: string, id: string): Promise<void> {
    const orgId = user.organizationId;
    await this.tx.run(async (db) => {
      await this.leads.findOneOrFail(orgId, leadId, db, leadScope(user));
      const before = await this.reminders.findOneOrFail(orgId, id, db, { leadId });
      await this.reminders.softDelete(orgId, id, db);
      await this.syncNextFollowUp(orgId, leadId, db);
      await this.audit.record({ actor: user, action: 'reminder.delete', entityType: 'lead', entityId: leadId, before }, db);
    });
  }

  /** GET /leads/overdue (record scope applies). */
  async overdueLeads(user: RequestUser, query: ListOverdueLeadsQueryDto): Promise<PaginatedResponse<LeadResponseDto>> {
    const now = new Date();
    const owner = query.ownerId === 'me' ? user.id : query.ownerId;
    const where = withScope<Prisma.LeadWhereInput>({ AND: [overdueLeadWhere(now), ...(owner ? [{ ownerId: owner }] : [])] }, leadScope(user));
    const { rows, total } = await this.leads.findPage(user.organizationId, { where, ...buildListArgs(query, { sortable: LEAD_SORTABLE, defaultSort: 'nextFollowUpAt' }) });
    return paginate(rows.map((r) => toLeadDto(r)), total, query);
  }

  /**
   * Periodic job: every pending reminder that passed its due time is flagged once — in-app
   * notification to the assignee (or lead owner) and a `lead.overdue` event for automations.
   */
  async flagOverdue(now: Date = new Date(), limit = 500): Promise<number> {
    const due = await this.reminders.findDueForFlagging(now, limit);
    let flagged = 0;
    for (const r of due) {
      if (!(await this.reminders.markFlagged(r.id, now))) continue;
      flagged++;
      const recipient = r.userId ?? r.lead.ownerId;
      if (recipient) {
        await this.notifications
          .create({
            organizationId: r.organizationId,
            userId: recipient,
            type: 'lead_overdue',
            title: `Follow-up overdue: ${r.lead.name}`,
            body: r.title,
            link: `/leads/${r.leadId}`,
            entityType: 'lead',
            entityId: r.leadId,
            data: { reminderId: r.id, dueAt: r.dueAt.toISOString() },
          })
          .catch((e: unknown) => this.logger.warn(`Overdue notification for reminder ${r.id} failed: ${(e as Error).message}`));
      }
      this.events?.emit(LEAD_OVERDUE_EVENT, {
        organizationId: r.organizationId,
        entityType: 'lead',
        entityId: r.leadId,
        actorId: null,
        reminderId: r.id,
        reminderTitle: r.title,
        dueAt: r.dueAt.toISOString(),
      });
    }
    if (flagged) this.logger.log(`Flagged ${flagged} overdue lead follow-up(s)`);
    return flagged;
  }

  private async syncNextFollowUp(orgId: string, leadId: string, db: Db): Promise<void> {
    const next = await this.reminders.earliestPendingDue(orgId, leadId, db);
    await this.leads.update(orgId, leadId, { nextFollowUpAt: next }, db);
  }
}
