import { BadRequestException, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { LeadScoreBreakdown, PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import type { LeadActivityType, NotificationType } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { splitName } from '../../common/mapping/serialize';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { isOwnOnly, leadScope, withScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { toClientDto } from '../clients/clients.mapper';
import { ClientsRepository } from '../clients/clients.repository';
import { CompaniesRepository } from '../companies/companies.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { DealsRepository } from '../deals/deals.repository';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectsRepository } from '../projects/projects.repository';
import { UsersRepository } from '../users/users.repository';
import type {
  AssignLeadDto,
  ConvertLeadDto,
  CreateLeadActivityDto,
  CreateLeadDto,
  UpdateLeadDto,
  UpdateLeadStatusDto,
} from './dto/lead-input.dto';
import type { LeadActivityResponseDto, LeadConversionResponseDto, LeadResponseDto } from './dto/lead-response.dto';
import type { ListLeadActivitiesQueryDto, ListLeadsQueryDto } from './dto/list-leads-query.dto';
import { LeadAssignmentService } from './lead-assignment.service';
import { overdueLeadWhere } from './lead-reminders.service';
import { LeadScoringService } from './lead-scoring.service';
import { toLeadActivityDto, toLeadDto } from './leads.mapper';
import type { LeadRow } from './leads.repository';
import {
  LEAD_ACTIVITY_SORTABLE,
  LEAD_SEARCH_FIELDS,
  LEAD_SORTABLE,
  LeadActivitiesRepository,
  LeadsRepository,
} from './leads.repository';

/** Activity types that count as "contacting" the lead (bump lastContactedAt). */
const CONTACT_ACTIVITY_TYPES = new Set<LeadActivityType>(['call', 'email', 'whatsapp', 'meeting']);

const ACTIVITY_TITLES: Record<LeadActivityType, string> = {
  call: 'Call logged',
  email: 'Email logged',
  whatsapp: 'WhatsApp message logged',
  meeting: 'Meeting logged',
  note: 'Note added',
  status_change: 'Status changed',
  task: 'Task',
  form_submission: 'Form submitted',
};

/** Pure: query DTO -> Prisma where (tenant scope is added by the repository). */
export function buildLeadFilters(query: ListLeadsQueryDto, now: Date = new Date()): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [];
  const search = buildSearchWhere(query.q, LEAD_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status) and.push({ status: { in: query.status } });
  if (query.source) and.push({ source: { in: query.source } });
  if (query.ownerId) and.push({ ownerId: query.ownerId === 'unassigned' ? null : query.ownerId });
  if (query.serviceInterest) and.push({ serviceInterest: { hasSome: query.serviceInterest } });
  const score = range(query.scoreMin, query.scoreMax);
  if (score) and.push({ score });
  const createdAt = range(query.createdFrom, query.createdTo);
  if (createdAt) and.push({ createdAt });
  if (query.overdue === true) and.push(overdueLeadWhere(now));
  return and.length ? { AND: and } : {};
}

/** Pure: DTO money string -> Prisma.Decimal (null clears, undefined leaves untouched). */
function money(value: string | null | undefined): Prisma.Decimal | null | undefined {
  if (value === undefined) return undefined;
  return value === null ? null : new Prisma.Decimal(value);
}

/**
 * REFERENCE SERVICE. Conventions demonstrated here:
 *  - every public method takes the RequestUser first; tenant = user.organizationId
 *  - reads/writes go through repositories (never PrismaService directly)
 *  - multi-write operations run in `this.tx.run(db => ...)`; pass `db` everywhere
 *  - audit every create/update/delete inside the same transaction
 *  - realtime notifications are sent AFTER the transaction commits
 *  - return mapped DTOs, never Prisma rows
 */
@Injectable()
export class LeadsService {
  private readonly logger = new Logger(LeadsService.name);

  constructor(
    private readonly leads: LeadsRepository,
    private readonly activities: LeadActivitiesRepository,
    private readonly users: UsersRepository,
    private readonly clients: ClientsRepository,
    private readonly companies: CompaniesRepository,
    private readonly contacts: ContactsRepository,
    private readonly deals: DealsRepository,
    private readonly audit: AuditService,
    private readonly activityLog: ActivityLogService,
    private readonly notifications: NotificationsService,
    private readonly tx: TransactionService,
    private readonly assignment: LeadAssignmentService,
    private readonly scoring: LeadScoringService,
    @Optional() private readonly events?: EventEmitter2,
    @Optional() private readonly projects?: ProjectsRepository,
  ) {}

  // ----- Queries -----------------------------------------------------------

  async list(user: RequestUser, query: ListLeadsQueryDto): Promise<PaginatedResponse<LeadResponseDto>> {
    const { rows, total } = await this.leads.findPage(user.organizationId, {
      where: withScope(buildLeadFilters(query), leadScope(user)),
      ...buildListArgs(query, { sortable: LEAD_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toLeadDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<LeadResponseDto> {
    return toLeadDto(await this.load(user, id));
  }

  /** POST /leads/:id/recalculate-score */
  async recalculateScore(user: RequestUser, id: string): Promise<{ lead: LeadResponseDto; breakdown: LeadScoreBreakdown }> {
    const lead = await this.load(user, id);
    const res = await this.scoring.recalculate(user.organizationId, lead);
    return { lead: toLeadDto(res.lead), breakdown: res.breakdown };
  }

  // ----- Commands ----------------------------------------------------------

  async create(user: RequestUser, dto: CreateLeadDto): Promise<LeadResponseDto> {
    const { notes, ...leadInput } = dto;
    const lead = await this.tx.run(async (db) => {
      if (leadInput.ownerId) await this.assertStaff(user.organizationId, leadInput.ownerId, 'ownerId', db);
      let ownerId = leadInput.ownerId;
      let assignedBy: string | null = null;
      if (ownerId === undefined && isOwnOnly(user, 'leads')) ownerId = user.id;
      if (ownerId === undefined) {
        const decision = await this.assignment.resolveOwner(
          user.organizationId,
          { source: leadInput.source ?? 'other', serviceInterest: leadInput.serviceInterest ?? [], estimatedValue: leadInput.estimatedValue ?? null },
          db,
        );
        if (decision) {
          ownerId = decision.userId;
          assignedBy = decision.ruleName;
        }
      }
      let created = await this.leads.create(
        user.organizationId,
        { ...leadInput, ...(ownerId !== undefined ? { ownerId } : {}), estimatedValue: money(leadInput.estimatedValue) },
        db,
      );
      await this.activities.create(
        user.organizationId,
        {
          leadId: created.id,
          userId: user.id,
          type: 'note',
          title: 'Lead created',
          description: notes ?? undefined,
          metadata: { source: created.source, ...(assignedBy ? { assignedByRule: assignedBy } : {}) },
        },
        db,
      );
      // An explicit score wins; otherwise the weighted formula sets it.
      if (leadInput.score === undefined) created = (await this.scoring.recalculate(user.organizationId, created, db)).lead;
      if (created.status === 'won') {
        const conv = await this.executeConversion(user, created, {}, db);
        created = conv.lead;
      }
      await this.audit.record({ actor: user, action: 'create', entityType: 'lead', entityId: created.id, after: created }, db);
      return created;
    });
    this.events?.emit('lead.created', { organizationId: user.organizationId, entityType: 'lead', entityId: lead.id, actorId: user.id, entity: toLeadDto(lead) });
    if (lead.ownerId) await this.notify(user, lead, lead.ownerId, 'lead_assigned', `New lead assigned: ${lead.name}`);
    return toLeadDto(lead);
  }

  async update(user: RequestUser, id: string, dto: UpdateLeadDto): Promise<LeadResponseDto> {
    const { estimatedValue, notes, ...rest } = dto;
    if (notes) {
      await this.activities.create(
        user.organizationId,
        { leadId: id, userId: user.id, type: 'note', title: 'Note added', description: notes },
      );
    }
    return this.applyChange(user, id, { ...rest, estimatedValue: money(estimatedValue) });
  }

  changeStatus(user: RequestUser, id: string, dto: UpdateLeadStatusDto): Promise<LeadResponseDto> {
    return this.applyChange(user, id, { status: dto.status, ...(dto.lostReason ? { lostReason: dto.lostReason } : {}) });
  }

  assign(user: RequestUser, id: string, dto: AssignLeadDto): Promise<LeadResponseDto> {
    return this.applyChange(user, id, { ownerId: dto.ownerId });
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    await this.tx.run(async (db) => {
      const before = await this.load(user, id, db);
      await this.leads.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'lead', entityId: id, before }, db);
    });
  }

  // ----- Activities --------------------------------------------------------

  async listActivities(
    user: RequestUser,
    leadId: string,
    query: ListLeadActivitiesQueryDto,
  ): Promise<PaginatedResponse<LeadActivityResponseDto>> {
    await this.load(user, leadId);
    const where: Prisma.LeadActivityWhereInput = { leadId };
    const search = buildSearchWhere(query.q, ['title', 'description'] as const);
    const { rows, total } = await this.activities.findPage(user.organizationId, {
      where: search ? { AND: [where, search] } : where,
      ...buildListArgs(query, { sortable: LEAD_ACTIVITY_SORTABLE, defaultSort: '-occurredAt' }),
    });
    return paginate(rows.map(toLeadActivityDto), total, query);
  }

  addActivity(user: RequestUser, leadId: string, dto: CreateLeadActivityDto): Promise<LeadActivityResponseDto> {
    return this.tx.run(async (db) => {
      const lead = await this.load(user, leadId, db);
      const occurredAt = dto.occurredAt ?? new Date();
      const activity = await this.activities.create(
        user.organizationId,
        {
          leadId,
          userId: user.id,
          type: dto.type,
          title: dto.title ?? ACTIVITY_TITLES[dto.type],
          description: dto.description,
          occurredAt,
          metadata: (dto.metadata ?? {}) as Prisma.InputJsonObject,
        },
        db,
      );
      let current = lead;
      if (CONTACT_ACTIVITY_TYPES.has(dto.type) && (!lead.lastContactedAt || lead.lastContactedAt < occurredAt)) {
        current = await this.leads.update(user.organizationId, leadId, { lastContactedAt: occurredAt }, db);
      }
      // Engagement feeds the score: recompute on every logged activity.
      await this.scoring.recalculate(user.organizationId, current, db);
      return toLeadActivityDto(activity);
    });
  }

  // ----- Conversion --------------------------------------------------------

  /**
   * Core conversion logic: company (reused by name) + client + primary contact +
   * optional initial delivery project (work) + optional deal; lead -> won with
   * convertedClientId; activity + audit.
   */
  private async executeConversion(
    user: RequestUser,
    lead: LeadRow,
    dto: ConvertLeadDto,
    db: Db,
  ): Promise<{
    lead: LeadRow;
    client: any;
    company: { id: string; name: string };
    contactId: string;
    dealId: string | null;
    projectName: string | null;
  }> {
    const orgId = user.organizationId;
    if (lead.convertedClientId) {
      throw new ConflictException({ message: 'Lead is already converted', details: { clientId: lead.convertedClientId } });
    }
    if (dto.accountManagerId) await this.assertStaff(orgId, dto.accountManagerId, 'accountManagerId', db);
    const accountManagerId = dto.accountManagerId ?? lead.ownerId ?? user.id;
    const companyName = (dto.companyName ?? lead.companyName ?? lead.name).trim();

    const company = await this.companies.findOrCreateByName(
      orgId,
      {
        name: companyName,
        industry: lead.industry,
        website: lead.website,
        email: lead.email,
        phone: lead.phone,
        city: lead.city,
        state: lead.state,
      },
      db,
    );
    const client = await this.clients.create(
      orgId,
      {
        name: dto.clientName ?? companyName,
        companyId: company.id,
        accountManagerId,
        industry: lead.industry,
        email: lead.email,
        phone: lead.phone,
        website: lead.website,
        city: lead.city,
        state: lead.state,
        status: 'onboarding',
        onboardingStage: 'not_started',
      },
      db,
    );
    const { firstName, lastName } = splitName(lead.name);
    const contact = await this.contacts.create(
      orgId,
      {
        firstName,
        lastName: lastName || null,
        email: lead.email,
        phone: lead.phone,
        whatsappNumber: lead.whatsappNumber,
        designation: lead.designation,
        companyId: company.id,
        clientId: client.id,
        leadId: lead.id,
        isPrimary: true,
        whatsappOptIn: Boolean(lead.whatsappNumber),
      },
      db,
    );

    let dealId: string | null = null;
    if (dto.createDeal) {
      const ps = await this.deals.resolvePipelineStage(orgId, db, dto.pipelineId, dto.stageId);
      if (!ps) throw new BadRequestException({ message: 'No matching pipeline/stage to create the deal in' });
      const deal = await this.deals.create(
        orgId,
        {
          pipelineId: ps.pipelineId,
          stageId: ps.stageId,
          probability: ps.probability,
          ownerId: lead.ownerId ?? user.id,
          leadId: lead.id,
          clientId: client.id,
          companyId: company.id,
          contactId: contact.id,
          title: dto.dealTitle ?? `${companyName} - ${lead.serviceInterest.join(', ') || 'engagement'}`,
          serviceType: lead.serviceInterest[0] ?? null,
          valueInr: money(dto.dealValueInr) ?? lead.estimatedValue ?? new Prisma.Decimal(0),
          expectedClose: dto.expectedClose,
        },
        db,
      );
      dealId = deal.id;
    }

    let projectName: string | null = null;
    if (this.projects) {
      const days = dto.projectDays ?? 30;
      const startDate = new Date();
      const dueDate = new Date(startDate.getTime() + days * 86_400_000);
      const rawServices = lead.serviceInterest ?? [];
      const servicesFormatted = rawServices.map((s) => s.replace(/_/g, ' ')).join(', ');
      projectName =
        dto.projectName?.trim() ||
        (servicesFormatted ? `${companyName} - ${servicesFormatted}` : `${companyName} - Client Delivery`);
      const codePrefix = companyName.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'PRJ');
      const code = `${codePrefix || 'PRJ'}-${Math.floor(100 + Math.random() * 900)}`;

      await this.projects.create(
        orgId,
        {
          name: projectName,
          code,
          clientId: client.id,
          managerId: accountManagerId,
          status: 'in_progress',
          priority: 'medium',
          startDate,
          dueDate,
          budget: dto.dealValueInr ? money(dto.dealValueInr) : lead.estimatedValue,
          description: `Client work converted from lead ${lead.name}. Scope: ${servicesFormatted || 'Consulting & Engineering'}.`,
        },
        db,
      );
    }

    const converted = await this.leads.update(
      orgId,
      lead.id,
      { status: 'won', convertedAt: new Date(), convertedClientId: client.id },
      db,
    );
    await this.activities.create(
      orgId,
      {
        leadId: lead.id,
        userId: user.id,
        type: 'status_change',
        title: `Converted to client ${client.name}`,
        metadata: { from: lead.status, to: 'won', clientId: client.id, dealId, projectName },
      },
      db,
    );
    await this.audit.record({ actor: user, action: 'convert', entityType: 'lead', entityId: lead.id, before: lead, after: converted }, db);
    await this.audit.record({ actor: user, action: 'create', entityType: 'client', entityId: client.id, after: client }, db);
    await this.activityLog.log(
      {
        actor: user,
        organizationId: orgId,
        entityType: 'client',
        entityId: client.id,
        action: 'client.created_from_lead',
        description: `Converted from lead ${lead.name}`,
        metadata: { leadId: lead.id, dealId, contactId: contact.id, projectName },
      },
      db,
    );

    return {
      lead: converted,
      client,
      company: { id: company.id, name: company.name },
      contactId: contact.id,
      dealId,
      projectName,
    };
  }

  async convert(user: RequestUser, id: string, dto: ConvertLeadDto): Promise<LeadConversionResponseDto> {
    const orgId = user.organizationId;
    const res = await this.tx.run(async (db) => {
      const lead = await this.load(user, id, db);
      return this.executeConversion(user, lead, dto, db);
    });

    try {
      const recipientId = res.client.accountManagerId ?? user.id;
      await this.notifications.create({
        organizationId: orgId,
        userId: recipientId,
        type: 'deal_won',
        title: `🎉 Lead Converted to Client: ${res.client.name}`,
        body: `Lead "${res.lead.name}" is confirmed & converted to active Client! Initial work project "${res.projectName ?? 'Client Delivery'}" is scheduled.`,
        link: `/clients/${res.client.id}`,
        entityType: 'client',
        entityId: res.client.id,
      });
      if (user.id !== recipientId) {
        await this.notifications.create({
          organizationId: orgId,
          userId: user.id,
          type: 'deal_won',
          title: `🎉 Lead Converted to Client: ${res.client.name}`,
          body: `Lead "${res.lead.name}" is confirmed & converted to active Client! Initial work project "${res.projectName ?? 'Client Delivery'}" is scheduled.`,
          link: `/clients/${res.client.id}`,
          entityType: 'client',
          entityId: res.client.id,
        });
      }
    } catch (e) {
      this.logger.warn(`Failed to dispatch conversion notification: ${(e as Error).message}`);
    }

    return {
      lead: toLeadDto(res.lead),
      client: toClientDto(res.client),
      company: res.company,
      contactId: res.contactId,
      dealId: res.dealId,
    };
  }

  // ----- Internals ---------------------------------------------------------

  /**
   * Single write path for PATCH, status and assign: validates references and
   * status rules, records status_change / assignment activities, audits the
   * diff, then notifies the (new) owner after commit.
   */
  private async applyChange(
    user: RequestUser,
    id: string,
    data: Omit<Prisma.LeadUncheckedUpdateInput, 'organizationId'> & {
      status?: LeadRow['status'];
      ownerId?: string | null;
      lostReason?: string | null;
    },
  ): Promise<LeadResponseDto> {
    const orgId = user.organizationId;
    const { before, after, autoConvertedClient } = await this.tx.run(async (db) => {
      const before = await this.load(user, id, db);
      const statusChanged = data.status !== undefined && data.status !== before.status;
      const ownerChanged = data.ownerId !== undefined && data.ownerId !== before.ownerId;

      if (ownerChanged && data.ownerId) await this.assertStaff(orgId, data.ownerId, 'ownerId', db);
      if (statusChanged && data.status === 'lost' && !(data.lostReason ?? before.lostReason)) {
        throw new BadRequestException({ message: 'lostReason is required when marking a lead as lost', details: { field: 'lostReason' } });
      }
      if (statusChanged && before.convertedClientId) {
        throw new ConflictException('The status of a converted lead cannot change');
      }

      // If status is set to 'won' and not yet converted, auto-convert to Client + Work
      if (statusChanged && data.status === 'won' && !before.convertedClientId) {
        const conv = await this.executeConversion(user, before, {}, db);
        const after = conv.lead;
        if (ownerChanged && data.ownerId) {
          await this.activities.create(
            orgId,
            {
              leadId: id,
              userId: user.id,
              type: 'note',
              title: after.owner ? `Assigned to ${after.owner.name}` : 'Unassigned',
              metadata: { fromOwnerId: before.ownerId, toOwnerId: after.ownerId },
            },
            db,
          );
        }
        return { before, after, autoConvertedClient: conv.client };
      }

      const after = await this.leads.update(orgId, id, data, db);

      if (statusChanged) {
        await this.activities.create(
          orgId,
          {
            leadId: id,
            userId: user.id,
            type: 'status_change',
            title: `Status changed from ${before.status} to ${after.status}`,
            metadata: { from: before.status, to: after.status, ...(after.lostReason && after.status === 'lost' ? { lostReason: after.lostReason } : {}) },
          },
          db,
        );
      }
      if (ownerChanged) {
        await this.activities.create(
          orgId,
          {
            leadId: id,
            userId: user.id,
            type: 'note',
            title: after.owner ? `Assigned to ${after.owner.name}` : 'Unassigned',
            metadata: { fromOwnerId: before.ownerId, toOwnerId: after.ownerId },
          },
          db,
        );
      }
      await this.audit.record({ actor: user, action: 'update', entityType: 'lead', entityId: id, before, after }, db);
      return { before, after, autoConvertedClient: null };
    });

    if (autoConvertedClient) {
      try {
        await this.notifications.create({
          organizationId: orgId,
          userId: autoConvertedClient.accountManagerId ?? user.id,
          type: 'deal_won',
          title: `🎉 Lead Marked Won: ${autoConvertedClient.name}`,
          body: `Lead "${after.name}" was marked Won and automatically converted to an active Client! Work is now visible in the Client section.`,
          link: `/clients/${autoConvertedClient.id}`,
          entityType: 'client',
          entityId: autoConvertedClient.id,
        });
      } catch (e) {
        this.logger.warn(`Failed to dispatch auto-conversion notification: ${(e as Error).message}`);
      }
    }

    if (after.status !== before.status) {
      this.events?.emit('lead.status_changed', { organizationId: orgId, entityType: 'lead', entityId: id, actorId: user.id, entity: toLeadDto(after), previous: { status: before.status } });
    }
    if (after.ownerId && after.ownerId !== before.ownerId) {
      this.events?.emit('lead.assigned', { organizationId: orgId, entityType: 'lead', entityId: id, actorId: user.id, entity: toLeadDto(after), previous: { ownerId: before.ownerId } });
      await this.notify(user, after, after.ownerId, 'lead_assigned', `Lead assigned to you: ${after.name}`);
    } else if (after.ownerId && after.status !== before.status) {
      await this.notify(user, after, after.ownerId, 'lead_status_changed', `${after.name} moved to ${after.status}`);
    }
    return toLeadDto(after);
  }

  /** Tenant + record-level scoped load (sales users: own leads only; others: 404). */
  private load(user: RequestUser, id: string, db?: Db): Promise<LeadRow> {
    const scope = leadScope(user);
    return scope ? this.leads.findOneOrFail(user.organizationId, id, db, scope) : this.leads.findOneOrFail(user.organizationId, id, db);
  }

  private async assertStaff(orgId: string, userId: string, field: string, db: Db): Promise<void> {
    if (!(await this.users.isAssignableStaff(orgId, userId, db))) {
      throw new BadRequestException({ message: `${field} must be an active staff user of this organization`, details: { field } });
    }
  }

  /** Fire-and-forget-safe: a failed notification never fails the request. */
  private async notify(actor: RequestUser, lead: LeadRow, userId: string, type: NotificationType, title: string): Promise<void> {
    if (userId === actor.id) return;
    try {
      await this.notifications.create({
        organizationId: actor.organizationId,
        userId,
        type,
        title,
        body: lead.companyName ?? undefined,
        link: `/leads/${lead.id}`,
        entityType: 'lead',
        entityId: lead.id,
        data: { actorId: actor.id, status: lead.status },
      });
    } catch (e) {
      this.logger.warn(`Notification for lead ${lead.id} failed: ${(e as Error).message}`);
    }
  }
}
