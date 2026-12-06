import { BadRequestException, Injectable } from '@nestjs/common';
import type { EntityType, NotificationType, Prisma } from '@prisma/client';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import { ClientsRepository } from '../clients/clients.repository';
import { renderDeep } from '../comms/lib/template-renderer';
import { ContactsRepository } from '../contacts/contacts.repository';
import { EmailService } from '../email/email.service';
import { LeadsRepository } from '../leads/leads.repository';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersRepository } from '../users/users.repository';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import type { AutomationJobData } from './automation.types';
import { AutomationRunsRepository } from './automations.repository';
import type { AutomationAction } from './lib/actions';
import { pickRoundRobin } from './lib/round-robin';

export type ActionOutput = Record<string, unknown>;

interface Target {
  clientId: string | null;
  leadId: string | null;
  contactId: string | null;
  email: string | null;
  phone: string | null;
  emailOptIn: boolean;
  whatsappOptIn: boolean;
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
/** Which column holds "the owner" for each assignable record type. */
const OWNER_FIELD: Partial<Record<EntityType, string>> = { lead: 'ownerId', deal: 'ownerId', client: 'accountManagerId', task: 'assigneeId' };

/** Where the user should land when a notification about the record is clicked. */
export function entityLink(type: EntityType | null, id: string | null): string | undefined {
  if (!type || !id) return undefined;
  const base: Partial<Record<EntityType, string>> = { lead: '/leads', client: '/clients', deal: '/deals', invoice: '/invoices', project: '/projects', task: '/tasks' };
  const path = base[type];
  return path ? (type === 'task' ? path : `${path}/${id}`) : undefined;
}

/** The staff member responsible for a record (lead owner, account manager, task assignee). */
export function ownerOf(entity: Record<string, unknown>): string | null {
  for (const key of ['ownerId', 'accountManagerId', 'assigneeId']) {
    const v = entity[key];
    if (typeof v === 'string' && v) return v;
  }
  return null;
}

@Injectable()
export class AutomationActionsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly leads: LeadsRepository,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly runs: AutomationRunsRepository,
    private readonly email: EmailService,
    private readonly whatsapp: WhatsappService,
    private readonly notifications: NotificationsService,
    private readonly tx: TransactionService,
  ) {}

  execute(action: AutomationAction, job: AutomationJobData): Promise<ActionOutput> {
    // `{{lead.name}}`-style placeholders in params are resolved against the CURRENT record (an earlier
    // assign_owner already updated it). Email subject/html are left for the email renderer, which HTML-escapes.
    const { subject, html, ...rest } = action.params ?? {};
    const params: Record<string, unknown> = { ...renderDeep(rest, this.vars(job)), ...(subject !== undefined ? { subject } : {}), ...(html !== undefined ? { html } : {}) };
    switch (action.type) {
      case 'assign_owner':
        return this.assignOwner(params, job);
      case 'create_task':
        return this.createTask(params, job);
      case 'send_email':
        return this.sendEmail(params, job);
      case 'send_whatsapp':
        return this.sendWhatsapp(params, job);
      case 'notify':
        return this.notify(params, job);
      default:
        throw new BadRequestException({ message: `Unsupported action ${String((action as { type?: unknown }).type)}` });
    }
  }

  private vars(job: AutomationJobData): Record<string, unknown> {
    return { entity: job.entity, previous: job.previous, [job.entityType ?? 'record']: job.entity };
  }

  // ----- assign_owner ------------------------------------------------------

  /**
   * Round-robin among active staff of a role / team / explicit list. The rotation cursor is the last
   * pick recorded on this automation's runs; a transaction-scoped advisory lock serializes concurrent runs.
   */
  private async assignOwner(params: Record<string, unknown>, job: AutomationJobData): Promise<ActionOutput> {
    if (!job.entityType || !job.entityId) throw new BadRequestException({ message: 'assign_owner needs a record to assign' });
    const orgId = job.organizationId;
    const role = str(params.role);
    const teamId = str(params.teamId);
    const userIds = Array.isArray(params.userIds) ? params.userIds.filter((u): u is string => typeof u === 'string') : [];

    let pool: { id: string; name: string; email: string }[] = [];
    const assignedTo = await this.tx.run(async (db) => {
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${job.automationId}))`;
      const candidates = await this.users.findMany(
        orgId,
        {
          where: {
            isPortalUser: false,
            status: 'active',
            ...(role ? { role: { name: role } } : {}),
            ...(teamId ? { teamMemberships: { some: { teamId, deletedAt: null } } } : {}),
            ...(userIds.length ? { id: { in: userIds } } : {}),
          },
        },
        db,
      );
      pool = candidates;
      const last = await this.runs.lastAssignedTo(orgId, job.automationId, db);
      const next = pickRoundRobin(candidates.map((c) => c.id), last);
      if (!next) throw new BadRequestException({ message: 'No active users match the assignment pool' });
      await this.setOwner(db, orgId, job.entityType as EntityType, job.entityId as string, next);
      // Persist the cursor immediately so a concurrent run sees it once this transaction commits.
      await db.automationRun.update({ where: { id: job.runId }, data: { result: { assignedTo: next } } });
      return next;
    });

    // Later actions (create_task assignee, templates) see the new owner.
    const owner = pool.find((u) => u.id === assignedTo);
    const field = OWNER_FIELD[job.entityType] ?? 'ownerId';
    job.entity = { ...job.entity, [field]: assignedTo, ...(owner ? { owner: { id: owner.id, name: owner.name, email: owner.email } } : {}) };

    const type: NotificationType = job.entityType === 'lead' ? 'lead_assigned' : job.entityType === 'task' ? 'task_assigned' : 'system';
    await this.notifications
      .create({
        organizationId: orgId,
        userId: assignedTo,
        type,
        title: `${this.titleOf(job)} was assigned to you`,
        link: entityLink(job.entityType, job.entityId),
        entityType: job.entityType,
        entityId: job.entityId,
        data: { automationId: job.automationId },
      })
      .catch(() => undefined);
    return { assignedTo };
  }

  private async setOwner(db: Db, orgId: string, type: EntityType, id: string, userId: string): Promise<void> {
    const where = { id, organizationId: orgId, deletedAt: null };
    let count = 0;
    switch (type) {
      case 'lead':
        ({ count } = await db.lead.updateMany({ where, data: { ownerId: userId } }));
        break;
      case 'client':
        ({ count } = await db.client.updateMany({ where, data: { accountManagerId: userId } }));
        break;
      case 'deal':
        ({ count } = await db.deal.updateMany({ where, data: { ownerId: userId } }));
        break;
      case 'task':
        ({ count } = await db.task.updateMany({ where, data: { assigneeId: userId } }));
        break;
      default:
        throw new BadRequestException({ message: `assign_owner does not support ${type} records` });
    }
    if (count === 0) throw new BadRequestException({ message: `${type} ${id} not found` });
  }

  private titleOf(job: AutomationJobData): string {
    const e = job.entity;
    return str(e.name) ?? str(e.title) ?? str(e.number) ?? `${job.entityType ?? 'Record'}`;
  }

  // ----- create_task -------------------------------------------------------

  private async createTask(params: Record<string, unknown>, job: AutomationJobData): Promise<ActionOutput> {
    const orgId = job.organizationId;
    const title = str(params.title);
    if (!title) throw new BadRequestException({ message: 'create_task needs a title' });
    const priority = PRIORITIES.find((p) => p === params.priority) ?? 'medium';
    const dueMs = typeof params.dueInHours === 'number' && params.dueInHours >= 0 ? params.dueInHours * 3_600_000 : typeof params.dueInDays === 'number' && params.dueInDays >= 0 ? params.dueInDays * 86_400_000 : null;
    const assignee = str(params.assignee) ?? str(params.assignTo) ?? 'owner';
    const assigneeId = assignee === 'owner' ? ownerOf(job.entity) : assignee === 'actor' ? job.actorId : assignee;
    const projectId = str(params.projectId) ?? (job.entityType === 'project' ? job.entityId : null);

    const description = [str(params.description), job.entityType && job.entityId ? `Created by automation for ${job.entityType} ${this.titleOf(job)}.` : undefined]
      .filter(Boolean)
      .join('\n\n');

    const task = await this.tx.run(async (db) => {
      if (assigneeId && !(await this.users.isAssignableStaff(orgId, assigneeId, db))) {
        throw new BadRequestException({ message: 'Task assignee must be an active staff user' });
      }
      if (projectId && (await db.project.count({ where: { id: projectId, organizationId: orgId, deletedAt: null } })) === 0) {
        throw new BadRequestException({ message: 'projectId not found' });
      }
      return db.task.create({
        data: {
          organizationId: orgId,
          title,
          description: description || null,
          priority,
          assigneeId: assigneeId ?? null,
          projectId: projectId ?? null,
          createdById: job.actorId && (await this.users.isAssignableStaff(orgId, job.actorId, db)) ? job.actorId : null,
          dueDate: dueMs === null ? null : new Date(Date.now() + dueMs),
        },
        select: { id: true },
      });
    });
    if (assigneeId) {
      await this.notifications
        .create({ organizationId: orgId, userId: assigneeId, type: 'task_assigned', title: `New task: ${title}`, link: '/tasks', entityType: 'task', entityId: task.id, data: { automationId: job.automationId } })
        .catch(() => undefined);
    }
    return { taskId: task.id, assigneeId: assigneeId ?? null };
  }

  // ----- send_email / send_whatsapp ---------------------------------------

  /** Finds who to message: the record itself (lead/client/contact) or the party referenced by it (invoice.clientId...). */
  private async resolveTarget(job: AutomationJobData): Promise<Target> {
    const orgId = job.organizationId;
    const e = job.entity;
    const refId = (key: string): string | null => (typeof e[key] === 'string' ? (e[key] as string) : null);
    const leadId = job.entityType === 'lead' ? job.entityId : refId('leadId');
    const clientId = job.entityType === 'client' ? job.entityId : refId('clientId');
    const contactId = job.entityType === 'contact' ? job.entityId : refId('contactId');

    if (contactId) {
      const c = await this.contacts.findOne(orgId, contactId);
      if (c) return { clientId: c.clientId, leadId: c.leadId, contactId: c.id, email: c.email, phone: c.whatsappNumber ?? c.phone, emailOptIn: c.emailOptIn, whatsappOptIn: c.whatsappOptIn };
    }
    if (clientId) {
      const c = await this.clients.findOne(orgId, clientId);
      if (c) return { clientId: c.id, leadId: null, contactId: null, email: c.email, phone: c.phone, emailOptIn: true, whatsappOptIn: true };
    }
    if (leadId) {
      const l = await this.leads.findOne(orgId, leadId);
      if (l) return { clientId: null, leadId: l.id, contactId: null, email: l.email, phone: l.whatsappNumber ?? l.phone, emailOptIn: true, whatsappOptIn: true };
    }
    throw new BadRequestException({ message: 'The record has no lead, client or contact to message' });
  }

  private async sendEmail(params: Record<string, unknown>, job: AutomationJobData): Promise<ActionOutput> {
    const target = await this.resolveTarget(job);
    const to = str(params.to) ?? target.email;
    if (!to) throw new BadRequestException({ message: 'No email address available for the recipient' });
    if (!target.emailOptIn) return { skipped: 'recipient opted out of email' };
    const ctx = { organizationId: job.organizationId, userId: null };
    const message = await this.tx.run((db) =>
      this.email.queueEmail(
        ctx,
        {
          to,
          templateId: str(params.templateId),
          subject: str(params.subject),
          html: str(params.html),
          clientId: target.clientId,
          leadId: target.leadId,
          contactId: target.contactId,
          variables: { ...this.vars(job), ...(typeof params.variables === 'object' && params.variables ? (params.variables as Record<string, unknown>) : {}) },
        },
        db,
      ),
    );
    await this.email.dispatch(job.organizationId, message.id);
    return { messageId: message.id, to };
  }

  private async sendWhatsapp(params: Record<string, unknown>, job: AutomationJobData): Promise<ActionOutput> {
    const target = await this.resolveTarget(job);
    const to = str(params.to) ?? target.phone;
    if (!to) throw new BadRequestException({ message: 'No WhatsApp number available for the recipient' });
    if (!target.whatsappOptIn) return { skipped: 'recipient has not opted in to WhatsApp' };
    const ctx = { organizationId: job.organizationId, userId: null };
    const { message, job: waJob } = await this.tx.run((db) =>
      this.whatsapp.queueWhatsapp(
        ctx,
        {
          to,
          clientId: target.clientId,
          leadId: target.leadId,
          contactId: target.contactId,
          templateName: str(params.templateName),
          templateId: str(params.templateId),
          language: str(params.language),
          variables: (Array.isArray(params.variables) || (params.variables && typeof params.variables === 'object') ? params.variables : undefined) as Record<string, unknown> | unknown[] | undefined,
          text: str(params.text),
        },
        db,
      ),
    );
    await this.whatsapp.dispatch(waJob);
    return { messageId: message.id, to };
  }

  // ----- notify ------------------------------------------------------------

  private async notify(params: Record<string, unknown>, job: AutomationJobData): Promise<ActionOutput> {
    const orgId = job.organizationId;
    const who = str(params.userId) ?? str(params.target) ?? 'owner';
    const userId = who === 'owner' ? (ownerOf(job.entity) ?? job.actorId) : who === 'actor' ? job.actorId : who;
    if (!userId) throw new BadRequestException({ message: 'notify has no recipient (record has no owner)' });
    if (!(await this.users.isAssignableStaff(orgId, userId))) throw new BadRequestException({ message: 'notify recipient must be an active staff user' });
    const title = str(params.title) as string;
    const n = await this.notifications.create({
      organizationId: orgId,
      userId,
      type: 'system',
      title,
      body: str(params.body),
      link: str(params.link) ?? entityLink(job.entityType, job.entityId),
      entityType: job.entityType ?? undefined,
      entityId: job.entityId ?? undefined,
      data: { automationId: job.automationId } as Prisma.InputJsonObject,
    });
    return { notificationId: n.id, userId };
  }
}
