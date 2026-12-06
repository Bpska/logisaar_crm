import { BadRequestException, ConflictException, HttpException, Injectable, Logger } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { escapeHtml } from '../comms/lib/template-renderer';
import { ContactsRepository } from '../contacts/contacts.repository';
import { EmailTemplatesRepository } from '../email/email-templates.repository';
import { EmailService } from '../email/email.service';
import { LeadsRepository } from '../leads/leads.repository';
import { QUEUE_NAMES } from '../queue/queue.constants';
import { QueueService } from '../queue/queue.service';
import { WhatsappTemplatesRepository } from '../whatsapp/whatsapp-templates.repository';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import type {
  CreateScheduledMessageDto,
  ListScheduledMessagesQueryDto,
  ScheduledMessageResponseDto,
  UpdateScheduledMessageDto,
} from './dto/scheduled-message.dto';
import { toScheduledMessageDto } from './scheduled-messages.mapper';
import { SCHEDULED_MESSAGE_SEARCH_FIELDS, SCHEDULED_MESSAGE_SORTABLE, ScheduledMessagesRepository } from './scheduled-messages.repository';

export const MAX_ATTEMPTS = 3;
/** Retry delay after a failed attempt: 1 min, 2 min, ... */
export const retryDelayMs = (attempts: number): number => attempts * 60_000;

export interface ScheduledMessageJobData {
  organizationId: string;
  scheduledMessageId: string;
}

/** Plain text -> HTML paragraphs; content that already looks like HTML is left alone. */
export function bodyToHtml(body: string): string {
  if (/<[a-z][\s\S]*>/i.test(body)) return body;
  return escapeHtml(body)
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export function buildScheduledMessageFilters(query: ListScheduledMessagesQueryDto): Prisma.ScheduledMessageWhereInput {
  const and: Prisma.ScheduledMessageWhereInput[] = [];
  const search = buildSearchWhere(query.q, SCHEDULED_MESSAGE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status) and.push({ status: { in: query.status } });
  if (query.channel) and.push({ channel: { in: query.channel } });
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.leadId) and.push({ leadId: query.leadId });
  if (query.contactId) and.push({ contactId: query.contactId });
  const when = range(query.scheduledFrom, query.scheduledTo);
  if (when) and.push({ scheduledFor: when });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class ScheduledMessagesService {
  private readonly logger = new Logger(ScheduledMessagesService.name);

  constructor(
    private readonly messages: ScheduledMessagesRepository,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly emailTemplates: EmailTemplatesRepository,
    private readonly whatsappTemplates: WhatsappTemplatesRepository,
    private readonly email: EmailService,
    private readonly whatsapp: WhatsappService,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- CRUD --------------------------------------------------------------

  async list(user: RequestUser, query: ListScheduledMessagesQueryDto): Promise<PaginatedResponse<ScheduledMessageResponseDto>> {
    const { rows, total } = await this.messages.findPage(user.organizationId, {
      where: buildScheduledMessageFilters(query),
      ...buildListArgs(query, { sortable: SCHEDULED_MESSAGE_SORTABLE, defaultSort: 'scheduledFor' }),
    });
    return paginate(rows.map(toScheduledMessageDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ScheduledMessageResponseDto> {
    return toScheduledMessageDto(await this.messages.findOneOrFail(user.organizationId, id));
  }

  async create(user: RequestUser, dto: CreateScheduledMessageDto): Promise<ScheduledMessageResponseDto> {
    this.assertFuture(dto.scheduledFor);
    const row = await this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.assertRefs(orgId, dto, db);
      this.assertContent(dto.channel, dto);
      await this.assertTemplates(orgId, dto, db);
      const toAddress = dto.toAddress?.trim() || (await this.defaultAddress(orgId, dto.channel, dto, db));
      if (!toAddress) throw new BadRequestException({ message: 'toAddress is required (the linked record has no address)', details: { field: 'toAddress' } });
      const created = await this.messages.create(
        orgId,
        {
          channel: dto.channel,
          toAddress,
          subject: dto.subject ?? null,
          body: dto.body ?? null,
          emailTemplateId: dto.emailTemplateId ?? null,
          whatsappTemplateId: dto.whatsappTemplateId ?? null,
          templateVariables: (dto.templateVariables ?? {}) as Prisma.InputJsonObject,
          clientId: dto.clientId ?? null,
          leadId: dto.leadId ?? null,
          contactId: dto.contactId ?? null,
          scheduledFor: dto.scheduledFor,
          createdById: user.id,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'scheduled_message.create', entityType: null, entityId: created.id, after: created }, db);
      return created;
    });
    await this.enqueueDelayed(row.organizationId, row.id, row.scheduledFor);
    return toScheduledMessageDto(row);
  }

  update(user: RequestUser, id: string, dto: UpdateScheduledMessageDto): Promise<ScheduledMessageResponseDto> {
    if (dto.scheduledFor) this.assertFuture(dto.scheduledFor);
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const before = await this.messages.findOneOrFail(orgId, id, db);
      if (before.status !== 'pending') throw new ConflictException({ message: `A ${before.status} message can no longer be edited` });
      const merged = { ...before, ...dto, channel: before.channel as 'email' | 'whatsapp' };
      await this.assertRefs(orgId, { ...dto }, db);
      this.assertContent(merged.channel, { subject: merged.subject ?? undefined, body: merged.body ?? undefined, emailTemplateId: merged.emailTemplateId ?? undefined, whatsappTemplateId: merged.whatsappTemplateId ?? undefined });
      await this.assertTemplates(orgId, dto, db);
      const { templateVariables, ...rest } = dto;
      const after = await this.messages.update(orgId, id, { ...rest, ...(templateVariables ? { templateVariables: templateVariables as Prisma.InputJsonObject } : {}) }, db);
      await this.audit.record({ actor: user, action: 'scheduled_message.update', entityType: null, entityId: id, before, after }, db);
      return toScheduledMessageDto(after);
    });
  }

  cancel(user: RequestUser, id: string): Promise<ScheduledMessageResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.messages.findOneOrFail(user.organizationId, id, db);
      if (!(await this.messages.cancelPending(user.organizationId, id, db))) {
        throw new ConflictException({ message: `A ${before.status} message cannot be cancelled` });
      }
      const after = await this.messages.findOneOrFail(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'scheduled_message.cancel', entityType: null, entityId: id, before, after }, db);
      return toScheduledMessageDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const existing = await this.messages.findOneOrFail(user.organizationId, id, db);
      if (existing.status === 'processing') throw new ConflictException({ message: 'The message is being sent right now' });
      const before = await this.messages.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'scheduled_message.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Dispatch ----------------------------------------------------------

  /** Adds a BullMQ delayed job (an accelerator: the poller remains the source of truth). No-op without Redis. */
  private async enqueueDelayed(orgId: string, id: string, at: Date): Promise<void> {
    try {
      const data: ScheduledMessageJobData = { organizationId: orgId, scheduledMessageId: id };
      const jobId = await this.queue.add(QUEUE_NAMES.scheduledMessages, 'send', data, { jobId: `sm-${id}`, delay: Math.max(0, at.getTime() - Date.now()), attempts: 1 });
      if (jobId) await this.messages.update(orgId, id, { jobId });
    } catch (e) {
      this.logger.warn(`Could not enqueue delayed job for ${id}: ${(e as Error).message}`);
    }
  }

  /** Poller entry point: sends every due message. Returns how many were handed to the channel queues. */
  async processDue(now = new Date(), limit = 50): Promise<number> {
    const due = await this.messages.findDue(now, limit);
    let sent = 0;
    for (const { id, organizationId } of due) if (await this.processOne(organizationId, id, now)) sent++;
    return sent;
  }

  /** Sends one message if it is due and not already claimed. Never throws. */
  async processOne(orgId: string, id: string, now = new Date()): Promise<boolean> {
    try {
      if (!(await this.messages.claim(orgId, id, now))) return false;
    } catch (e) {
      this.logger.error(`Claiming scheduled message ${id} failed: ${(e as Error).message}`);
      return false;
    }
    const row = await this.messages.findOne(orgId, id);
    if (!row) return false;
    try {
      const ctx = { organizationId: orgId, userId: row.createdById };
      const refs = { clientId: row.clientId, leadId: row.leadId, contactId: row.contactId };
      const variables = (row.templateVariables ?? {}) as Record<string, unknown>;
      let messageId: string;
      let conversationId: string;
      let after: () => Promise<void>;
      if (row.channel === 'email') {
        const m = await this.tx.run((db) =>
          this.email.queueEmail(ctx, { to: row.toAddress, subject: row.subject ?? undefined, html: row.body ? bodyToHtml(row.body) : undefined, templateId: row.emailTemplateId, variables, ...refs }, db),
        );
        [messageId, conversationId, after] = [m.id, m.conversationId, () => this.email.dispatch(orgId, m.id)];
      } else {
        const q = await this.tx.run((db) =>
          this.whatsapp.queueWhatsapp(
            ctx,
            { to: row.toAddress, templateId: row.whatsappTemplateId, variables, text: row.whatsappTemplateId ? undefined : (row.body ?? undefined), ...refs },
            db,
          ),
        );
        [messageId, conversationId, after] = [q.message.id, q.message.conversationId, () => this.whatsapp.dispatch(q.job)];
      }
      await this.messages.update(orgId, id, { status: 'sent', sentAt: new Date(), messageId, conversationId, error: null });
      await after();
      return true;
    } catch (e) {
      const error = (e as Error).message.slice(0, 500);
      // Validation problems (deleted template, bad number) will not fix themselves; transient errors retry with backoff.
      const permanent = e instanceof HttpException && e.getStatus() < 500;
      const giveUp = permanent || row.attempts >= MAX_ATTEMPTS;
      this.logger.warn(`Scheduled message ${id} attempt ${row.attempts} failed${giveUp ? '' : ' (will retry)'}: ${error}`);
      await this.messages
        .update(orgId, id, giveUp ? { status: 'failed', error } : { status: 'pending', error, scheduledFor: new Date(Date.now() + retryDelayMs(row.attempts)) })
        .catch(() => undefined);
      return false;
    }
  }

  // ----- Guards ------------------------------------------------------------

  private assertFuture(at: Date): void {
    if (at.getTime() < Date.now() - 60_000) throw new BadRequestException({ message: 'scheduledFor must not be in the past', details: { field: 'scheduledFor' } });
  }

  private assertContent(channel: 'email' | 'whatsapp', c: { subject?: string; body?: string; emailTemplateId?: string; whatsappTemplateId?: string }): void {
    if (channel === 'email') {
      if (c.whatsappTemplateId) throw new BadRequestException({ message: 'An email cannot use a WhatsApp template', details: { field: 'whatsappTemplateId' } });
      if (!c.emailTemplateId && !(c.subject && c.body)) throw new BadRequestException({ message: 'An email needs subject and body, or an emailTemplateId' });
    } else {
      if (c.emailTemplateId) throw new BadRequestException({ message: 'A WhatsApp message cannot use an email template', details: { field: 'emailTemplateId' } });
      if (!!c.whatsappTemplateId === !!c.body) throw new BadRequestException({ message: 'A WhatsApp message needs either body text or a whatsappTemplateId' });
    }
  }

  private async assertRefs(orgId: string, c: { clientId?: string; leadId?: string; contactId?: string }, db: Db): Promise<void> {
    const checks: [string | undefined, () => Promise<boolean>, string][] = [
      [c.clientId, () => this.clients.exists(orgId, c.clientId as string, db), 'clientId'],
      [c.contactId, () => this.contacts.exists(orgId, c.contactId as string, db), 'contactId'],
      [c.leadId, () => this.leads.exists(orgId, c.leadId as string, db), 'leadId'],
    ];
    for (const [value, check, field] of checks) {
      if (value && !(await check())) throw new BadRequestException({ message: `${field} not found`, details: { field } });
    }
  }

  private async assertTemplates(orgId: string, c: { emailTemplateId?: string; whatsappTemplateId?: string }, db: Db): Promise<void> {
    if (c.emailTemplateId && !(await this.emailTemplates.exists(orgId, c.emailTemplateId, db))) {
      throw new BadRequestException({ message: 'emailTemplateId not found', details: { field: 'emailTemplateId' } });
    }
    if (c.whatsappTemplateId) {
      const t = await this.whatsappTemplates.findOne(orgId, c.whatsappTemplateId, db);
      if (!t) throw new BadRequestException({ message: 'whatsappTemplateId not found', details: { field: 'whatsappTemplateId' } });
      if (t.approvalStatus !== 'approved') throw new BadRequestException({ message: `Template "${t.name}" is ${t.approvalStatus}; only approved templates can be sent`, details: { field: 'whatsappTemplateId' } });
    }
  }

  private async defaultAddress(orgId: string, channel: 'email' | 'whatsapp', c: { clientId?: string; leadId?: string; contactId?: string }, db: Db): Promise<string | null> {
    if (c.contactId) {
      const x = await this.contacts.findOne(orgId, c.contactId, db);
      return (channel === 'email' ? x?.email : (x?.whatsappNumber ?? x?.phone)) ?? null;
    }
    if (c.clientId) {
      const x = await this.clients.findOne(orgId, c.clientId, db);
      return (channel === 'email' ? x?.email : x?.phone) ?? null;
    }
    if (c.leadId) {
      const x = await this.leads.findOne(orgId, c.leadId, db);
      return (channel === 'email' ? x?.email : (x?.whatsappNumber ?? x?.phone)) ?? null;
    }
    return null;
  }
}
