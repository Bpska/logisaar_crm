import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { CampaignRecipientStatus, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { MessagesRepository } from '../comms/comms.repository';
import type { MessageStatusChangedEvent } from '../comms/threads.service';
import { MESSAGE_STATUS_CHANGED } from '../comms/threads.service';
import { ContactsRepository } from '../contacts/contacts.repository';
import { EmailTemplatesRepository } from '../email/email-templates.repository';
import { EmailService } from '../email/email.service';
import { UnsubscribesRepository } from '../email/email-hub.repository';
import { LeadsRepository } from '../leads/leads.repository';
import { TaggablesRepository } from '../tags/tags.repository';
import { WhatsappTemplatesRepository } from '../whatsapp/whatsapp-templates.repository';
import { WhatsappService } from '../whatsapp/whatsapp.service';
import { toCampaignDto, toCampaignRecipientDto } from './campaigns.mapper';
import type { CampaignRecipientRow, CampaignRow } from './campaigns.repository';
import {
  CAMPAIGN_SEARCH_FIELDS,
  CAMPAIGN_SORTABLE,
  CampaignRecipientsRepository,
  CampaignsRepository,
  RECIPIENT_SEARCH_FIELDS,
  RECIPIENT_SORTABLE,
} from './campaigns.repository';
import type {
  BuildRecipientsResultDto,
  CampaignRecipientResponseDto,
  CampaignResponseDto,
  CreateCampaignDto,
  ListCampaignRecipientsQueryDto,
  ListCampaignsQueryDto,
  ScheduleCampaignDto,
  UpdateCampaignDto,
} from './dto/campaign.dto';
import type { AudienceFilter, CampaignChannel, DesiredRecipient } from './lib/audience';
import { buildClientWhere, buildContactWhere, buildLeadWhere, dedupeRecipients, MAX_RECIPIENTS, validateAudienceFilter } from './lib/audience';

/** Campaigns can only be edited / (re)started from these states. */
const EDITABLE = ['draft', 'scheduled', 'paused'] as const;
const BATCH = 50;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function buildCampaignFilters(query: ListCampaignsQueryDto): Prisma.CampaignWhereInput {
  const and: Prisma.CampaignWhereInput[] = [];
  const search = buildSearchWhere(query.q, CAMPAIGN_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.status) and.push({ status: { in: query.status } });
  if (query.channel) and.push({ channel: { in: query.channel } });
  return and.length ? { AND: and } : {};
}

export interface CampaignCounters {
  totalRecipients: number;
  sentCount: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  pending: number;
}

/** Aggregates recipient status counts into the campaign counters (cumulative: a read message was also delivered and sent). */
export function deriveCounters(counts: Partial<Record<CampaignRecipientStatus, number>>): CampaignCounters {
  const n = (s: CampaignRecipientStatus) => counts[s] ?? 0;
  const total = Object.values(counts).reduce<number>((a, b) => a + (b ?? 0), 0);
  return {
    totalRecipients: total,
    sentCount: n('sent') + n('delivered') + n('read') + n('clicked'),
    deliveredCount: n('delivered') + n('read') + n('clicked'),
    readCount: n('read') + n('clicked'),
    failedCount: n('failed') + n('bounced'),
    pending: n('pending'),
  };
}

const RANK: Partial<Record<CampaignRecipientStatus, number>> = { pending: 0, sent: 1, delivered: 2, read: 3, clicked: 4 };

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);

  constructor(
    private readonly campaigns: CampaignsRepository,
    private readonly recipients: CampaignRecipientsRepository,
    private readonly leads: LeadsRepository,
    private readonly contacts: ContactsRepository,
    private readonly clients: ClientsRepository,
    private readonly taggables: TaggablesRepository,
    private readonly emailTemplates: EmailTemplatesRepository,
    private readonly whatsappTemplates: WhatsappTemplatesRepository,
    private readonly messages: MessagesRepository,
    private readonly email: EmailService,
    private readonly whatsapp: WhatsappService,
    private readonly unsubscribes: UnsubscribesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
  ) {}

  // ----- Queries -----------------------------------------------------------

  async list(user: RequestUser, query: ListCampaignsQueryDto): Promise<PaginatedResponse<CampaignResponseDto>> {
    const { rows, total } = await this.campaigns.findPage(user.organizationId, {
      where: buildCampaignFilters(query),
      ...buildListArgs(query, { sortable: CAMPAIGN_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toCampaignDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<CampaignResponseDto> {
    return toCampaignDto(await this.campaigns.findOneOrFail(user.organizationId, id));
  }

  async listRecipients(user: RequestUser, id: string, query: ListCampaignRecipientsQueryDto): Promise<PaginatedResponse<CampaignRecipientResponseDto>> {
    await this.campaigns.findOneOrFail(user.organizationId, id);
    const and: Prisma.CampaignRecipientWhereInput[] = [{ campaignId: id }];
    const search = buildSearchWhere(query.q, RECIPIENT_SEARCH_FIELDS);
    if (search) and.push(search);
    if (query.status) and.push({ status: { in: query.status } });
    const { rows, total } = await this.recipients.findPage(user.organizationId, {
      where: { AND: and },
      ...buildListArgs(query, { sortable: RECIPIENT_SORTABLE, defaultSort: 'createdAt' }),
    });
    return paginate(rows.map(toCampaignRecipientDto), total, query);
  }

  // ----- CRUD --------------------------------------------------------------

  create(user: RequestUser, dto: CreateCampaignDto): Promise<CampaignResponseDto> {
    this.assertAudience(dto.audienceFilter);
    return this.tx.run(async (db) => {
      await this.assertTemplates(user.organizationId, dto.channel, dto.emailTemplateId, dto.whatsappTemplateId, db);
      const row = await this.campaigns.create(
        user.organizationId,
        {
          name: dto.name,
          description: dto.description ?? null,
          channel: dto.channel,
          emailTemplateId: dto.emailTemplateId ?? null,
          whatsappTemplateId: dto.whatsappTemplateId ?? null,
          audienceFilter: dto.audienceFilter as unknown as Prisma.InputJsonObject,
          createdById: user.id,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'campaign', entityId: row.id, after: row }, db);
      return toCampaignDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateCampaignDto): Promise<CampaignResponseDto> {
    if (dto.audienceFilter) this.assertAudience(dto.audienceFilter);
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const before = await this.campaigns.findOneOrFail(orgId, id, db);
      this.assertEditable(before);
      const channel = dto.channel ?? (before.channel as CampaignChannel);
      if (dto.channel && dto.channel !== before.channel && before.totalRecipients > 0) {
        throw new ConflictException({ message: 'The channel cannot change once recipients were built; rebuild the audience on a new campaign' });
      }
      await this.assertTemplates(orgId, channel, dto.emailTemplateId, dto.whatsappTemplateId, db);
      const { audienceFilter, ...rest } = dto;
      const after = await this.campaigns.update(orgId, id, { ...rest, ...(audienceFilter ? { audienceFilter: audienceFilter as unknown as Prisma.InputJsonObject } : {}) }, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'campaign', entityId: id, before, after }, db);
      return toCampaignDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const existing = await this.campaigns.findOneOrFail(user.organizationId, id, db);
      if (existing.status === 'sending') throw new ConflictException({ message: 'Pause or cancel the campaign before deleting it' });
      const before = await this.campaigns.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'campaign', entityId: id, before }, db);
    });
  }

  // ----- Recipients --------------------------------------------------------

  /** Resolves the audience filter against leads / contacts / clients and syncs the pending recipients. */
  buildRecipients(user: RequestUser, id: string): Promise<BuildRecipientsResultDto> {
    return this.tx.run(async (db) => {
      const campaign = await this.campaigns.findOneOrFail(user.organizationId, id, db);
      this.assertEditable(campaign);
      const result = await this.syncAudience(campaign, db);
      await this.audit.record({ actor: user, action: 'campaign.build_recipients', entityType: 'campaign', entityId: id, after: result }, db);
      return result;
    });
  }

  private async syncAudience(campaign: CampaignRow, db?: Db): Promise<BuildRecipientsResultDto> {
    const orgId = campaign.organizationId;
    const desired = await this.resolveAudience(campaign, db);
    const { added, removed } = await this.recipients.syncPending(orgId, campaign.id, desired, db);
    const total = await this.recipients.count(orgId, { campaignId: campaign.id }, db);
    await this.campaigns.update(orgId, campaign.id, { totalRecipients: total }, db);
    return { total, added, removed };
  }

  private async resolveAudience(campaign: CampaignRow, db?: Db): Promise<DesiredRecipient[]> {
    const orgId = campaign.organizationId;
    const channel = campaign.channel as CampaignChannel;
    const filter = campaign.audienceFilter as unknown as AudienceFilter;
    if (!filter?.entity) throw new BadRequestException({ message: 'The campaign has no audience filter', details: { field: 'audienceFilter' } });
    const tagged = filter.tagIds?.length ? await this.taggables.entityIdsForTags(orgId, filter.tagIds, filter.entity, db) : undefined;
    const take = MAX_RECIPIENTS * 2; // raw rows; unusable / duplicate addresses are dropped below
    const order = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];

    let out: DesiredRecipient[];
    if (filter.entity === 'lead') {
      const rows = await this.leads.findMany(orgId, { where: buildLeadWhere(filter, tagged), orderBy: order, take }, db);
      out = dedupeRecipients(channel, rows.map((l) => ({ address: channel === 'email' ? l.email : (l.whatsappNumber ?? l.phone), recipient: { leadId: l.id, contactId: null, clientId: null, name: l.name, variables: { name: l.name } } })));
    } else if (filter.entity === 'contact') {
      const rows = await this.contacts.findMany(orgId, { where: buildContactWhere(filter, channel, tagged), orderBy: order, take }, db);
      out = dedupeRecipients(
        channel,
        rows.map((c) => {
          const name = [c.firstName, c.lastName].filter(Boolean).join(' ');
          return { address: channel === 'email' ? c.email : (c.whatsappNumber ?? c.phone), recipient: { leadId: c.leadId, contactId: c.id, clientId: c.clientId, name, variables: { name, firstName: c.firstName } } };
        }),
      );
    } else {
      const rows = await this.clients.findMany(orgId, { where: buildClientWhere(filter, tagged), orderBy: order, take }, db);
      out = dedupeRecipients(channel, rows.map((c) => ({ address: channel === 'email' ? c.email : c.phone, recipient: { leadId: null, contactId: null, clientId: c.id, name: c.name, variables: { name: c.name } } })));
    }
    if (out.length > MAX_RECIPIENTS) {
      throw new BadRequestException({ message: `The audience has more than ${MAX_RECIPIENTS} recipients; narrow the filter`, details: { field: 'audienceFilter' } });
    }
    return out;
  }

  // ----- Lifecycle ---------------------------------------------------------

  async schedule(user: RequestUser, id: string, dto: ScheduleCampaignDto): Promise<CampaignResponseDto> {
    if (dto.scheduledAt.getTime() <= Date.now() + 5_000) {
      throw new BadRequestException({ message: 'scheduledAt must be in the future', details: { field: 'scheduledAt' } });
    }
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const before = await this.campaigns.findOneOrFail(orgId, id, db);
      this.assertEditable(before);
      await this.assertReadyToSend(before, db);
      if (before.totalRecipients === 0) await this.syncAudience(before, db);
      const after = await this.campaigns.update(orgId, id, { status: 'scheduled', scheduledAt: dto.scheduledAt }, db);
      if (after.totalRecipients === 0) throw new BadRequestException({ message: 'The audience is empty; nothing to schedule' });
      await this.audit.record({ actor: user, action: 'campaign.schedule', entityType: 'campaign', entityId: id, before, after }, db);
      return toCampaignDto(after);
    });
  }

  /** POST /campaigns/:id/send: moves to `sending` and enqueues one email / WhatsApp message per pending recipient. */
  async send(user: RequestUser, id: string): Promise<CampaignResponseDto> {
    const orgId = user.organizationId;
    const started = await this.tx.run(async (db) => {
      const before = await this.campaigns.findOneOrFail(orgId, id, db);
      this.assertEditable(before);
      await this.assertReadyToSend(before, db);
      if (before.totalRecipients === 0) await this.syncAudience(before, db);
      const ok = await this.campaigns.transition(orgId, id, { in: [...EDITABLE] }, { status: 'sending', startedAt: before.startedAt ?? new Date(), scheduledAt: null }, db);
      if (!ok) throw new ConflictException({ message: 'The campaign is already being sent' });
      const after = await this.campaigns.findOneOrFail(orgId, id, db);
      if (after.totalRecipients === 0) throw new BadRequestException({ message: 'The audience is empty; nothing to send' });
      await this.audit.record({ actor: user, action: 'campaign.send', entityType: 'campaign', entityId: id, before, after }, db);
      return after;
    });
    await this.dispatchRecipients(started);
    return toCampaignDto(await this.campaigns.findOneOrFail(orgId, id));
  }

  pause(user: RequestUser, id: string): Promise<CampaignResponseDto> {
    return this.transitionWithAudit(user, id, ['sending'], 'paused', 'campaign.pause');
  }

  cancel(user: RequestUser, id: string): Promise<CampaignResponseDto> {
    return this.transitionWithAudit(user, id, ['draft', 'scheduled', 'sending', 'paused'], 'cancelled', 'campaign.cancel');
  }

  private transitionWithAudit(user: RequestUser, id: string, from: CampaignRow['status'][], to: CampaignRow['status'], action: string): Promise<CampaignResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.campaigns.findOneOrFail(user.organizationId, id, db);
      if (!from.includes(before.status)) throw new ConflictException({ message: `A ${before.status} campaign cannot be moved to ${to}` });
      const ok = await this.campaigns.transition(user.organizationId, id, { in: from }, { status: to, ...(to === 'cancelled' ? { completedAt: new Date() } : {}) }, db);
      if (!ok) throw new ConflictException({ message: 'The campaign changed state; reload and retry' });
      const after = await this.campaigns.findOneOrFail(user.organizationId, id, db);
      await this.audit.record({ actor: user, action, entityType: 'campaign', entityId: id, before, after }, db);
      return toCampaignDto(after);
    });
  }

  /** Scheduler entry point: starts every scheduled campaign that is due. Safe to call concurrently. */
  async runDueCampaigns(now = new Date()): Promise<number> {
    const due = await this.campaigns.findDue(now);
    let started = 0;
    for (const { id, organizationId } of due) {
      try {
        const ok = await this.campaigns.transition(organizationId, id, 'scheduled', { status: 'sending', startedAt: now, scheduledAt: null });
        if (!ok) continue;
        started++;
        await this.dispatchRecipients(await this.campaigns.findOneOrFail(organizationId, id));
      } catch (e) {
        this.logger.error(`Scheduled campaign ${id} failed to start: ${(e as Error).message}`);
      }
    }
    return started;
  }

  // ----- Sending -----------------------------------------------------------

  /** Enqueues sends for pending recipients in batches until none are left or the campaign stops being `sending`. */
  private async dispatchRecipients(campaign: CampaignRow): Promise<void> {
    const orgId = campaign.organizationId;
    const attempted = new Set<string>(); // guards against spinning on a row whose failure could not be recorded
    for (;;) {
      const current = await this.campaigns.findOne(orgId, campaign.id);
      if (!current || current.status !== 'sending') return;
      const batch = await this.recipients.findMany(orgId, {
        where: { campaignId: campaign.id, status: 'pending', messageId: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: BATCH,
      });
      const fresh = batch.filter((r) => !attempted.has(r.id));
      if (fresh.length === 0) break;
      const delayMs = campaign.channel === 'whatsapp' ? this.whatsappBulkDelayMs() : 0;
      for (const recipient of fresh) {
        attempted.add(recipient.id);
        await this.sendOne(current, recipient);
        if (delayMs > 0) await sleep(delayMs);
      }
    }
    await this.refreshCounters(orgId, campaign.id);
  }

  /** `WHATSAPP_BULK_RATE_PER_MINUTE` (default 60) throttles broadcast sends to stay under Meta's rate limits. */
  private whatsappBulkDelayMs(): number {
    const perMinute = Math.max(1, Number(this.config.get<string>('WHATSAPP_BULK_RATE_PER_MINUTE') ?? 60));
    return Math.ceil(60_000 / perMinute);
  }

  private async sendOne(campaign: CampaignRow, recipient: CampaignRecipientRow): Promise<void> {
    const orgId = campaign.organizationId;
    const ctx = { organizationId: orgId, userId: campaign.createdById };
    const refs = { clientId: recipient.clientId, leadId: recipient.leadId, contactId: recipient.contactId };
    const variables = { ...(recipient.variables as Record<string, unknown>), campaign: { name: campaign.name } };
    try {
      if (campaign.channel === 'email' && (await this.unsubscribes.isUnsubscribed(orgId, recipient.address))) {
        await this.recipients.update(orgId, recipient.id, { status: 'failed', error: 'Recipient has unsubscribed' });
        return;
      }
      if (campaign.channel === 'email') {
        const message = await this.tx.run(async (db) => {
          const m = await this.email.queueEmail(ctx, { to: recipient.address, templateId: campaign.emailTemplateId, variables, campaignId: campaign.id, ...refs }, db);
          await this.recipients.update(orgId, recipient.id, { messageId: m.id }, db);
          return m;
        });
        await this.email.dispatch(orgId, message.id);
      } else {
        const { job } = await this.tx.run(async (db) => {
          const q = await this.whatsapp.queueWhatsapp(ctx, { to: recipient.address, templateId: campaign.whatsappTemplateId, variables, campaignId: campaign.id, ...refs }, db);
          await this.recipients.update(orgId, recipient.id, { messageId: q.message.id }, db);
          return q;
        });
        await this.whatsapp.dispatch(job);
      }
    } catch (e) {
      // Queueing failed (e.g. missing template variable): record it and keep going with the rest.
      this.logger.warn(`Campaign ${campaign.id}: ${recipient.address} not queued: ${(e as Error).message}`);
      await this.recipients.update(orgId, recipient.id, { status: 'failed', error: (e as Error).message.slice(0, 500) }).catch(() => undefined);
    }
  }

  // ----- Delivery feedback -------------------------------------------------

  /** Mirrors message delivery receipts onto the recipient and refreshes the campaign counters. */
  @OnEvent(MESSAGE_STATUS_CHANGED, { async: true })
  async onMessageStatusChanged(event: MessageStatusChangedEvent): Promise<void> {
    if (!event.campaignId) return;
    try {
      const orgId = event.organizationId;
      const recipient = await this.recipients.findByMessageId(orgId, event.messageId);
      if (!recipient) return;
      const at = new Date();
      let data: Prisma.CampaignRecipientUncheckedUpdateInput | null = null;
      if (event.status === 'failed') {
        const message = await this.messages.findOne(orgId, event.messageId);
        if ((RANK[recipient.status] ?? 0) < 1) data = { status: 'failed', error: message?.error ?? 'Delivery failed' };
      } else if (event.status === 'sent' || event.status === 'delivered' || event.status === 'read') {
        const next: CampaignRecipientStatus = event.status;
        if ((RANK[next] ?? 0) > (RANK[recipient.status] ?? 0)) {
          data = {
            status: next,
            error: null,
            ...(next === 'sent' ? { sentAt: at } : {}),
            ...(next === 'delivered' ? { deliveredAt: at, sentAt: recipient.sentAt ?? at } : {}),
            ...(next === 'read' ? { readAt: at, deliveredAt: recipient.deliveredAt ?? at, sentAt: recipient.sentAt ?? at } : {}),
          };
        }
      }
      if (data) await this.recipients.update(orgId, recipient.id, data);
      await this.refreshCounters(orgId, event.campaignId);
    } catch (e) {
      this.logger.error(`Campaign counter update failed: ${(e as Error).message}`);
    }
  }

  /** Recomputes the counters from recipient rows (idempotent) and completes a finished `sending` campaign. */
  async refreshCounters(orgId: string, campaignId: string): Promise<void> {
    const counters = deriveCounters(await this.recipients.statusCounts(orgId, campaignId));
    const { pending, ...counts } = counters;
    const campaign = await this.campaigns.findOne(orgId, campaignId);
    if (!campaign) return;
    await this.campaigns.update(orgId, campaignId, counts);
    if (campaign.status === 'sending' && pending === 0 && counts.totalRecipients > 0) {
      await this.campaigns.transition(orgId, campaignId, 'sending', { status: 'sent', completedAt: new Date() });
    }
  }

  // ----- Guards ------------------------------------------------------------

  private assertAudience(filter: AudienceFilter): void {
    const errors = validateAudienceFilter(filter);
    if (errors.length) throw new BadRequestException({ message: 'Invalid audience filter', details: errors.map((message) => ({ field: 'audienceFilter', message })) });
  }

  private assertEditable(campaign: CampaignRow): void {
    if (!(EDITABLE as readonly string[]).includes(campaign.status)) {
      throw new ConflictException({ message: `A ${campaign.status} campaign cannot be changed or started` });
    }
  }

  private async assertTemplates(orgId: string, channel: CampaignChannel, emailTemplateId: string | undefined, whatsappTemplateId: string | undefined, db?: Db): Promise<void> {
    if (emailTemplateId && !(await this.emailTemplates.exists(orgId, emailTemplateId, db))) {
      throw new BadRequestException({ message: 'emailTemplateId not found', details: { field: 'emailTemplateId' } });
    }
    if (whatsappTemplateId) {
      const t = await this.whatsappTemplates.findOne(orgId, whatsappTemplateId, db);
      if (!t) throw new BadRequestException({ message: 'whatsappTemplateId not found', details: { field: 'whatsappTemplateId' } });
      if (t.approvalStatus !== 'approved') throw new BadRequestException({ message: `Template "${t.name}" is ${t.approvalStatus}; only approved templates can be used`, details: { field: 'whatsappTemplateId' } });
    }
    if (channel === 'email' && whatsappTemplateId) throw new BadRequestException({ message: 'An email campaign cannot use a WhatsApp template', details: { field: 'whatsappTemplateId' } });
    if (channel === 'whatsapp' && emailTemplateId) throw new BadRequestException({ message: 'A WhatsApp campaign cannot use an email template', details: { field: 'emailTemplateId' } });
  }

  private async assertReadyToSend(campaign: CampaignRow, db?: Db): Promise<void> {
    const field = campaign.channel === 'email' ? 'emailTemplateId' : 'whatsappTemplateId';
    if (!campaign[field]) throw new BadRequestException({ message: `${field} is required before sending`, details: { field } });
    if (campaign.channel === 'whatsapp') {
      const t = await this.whatsappTemplates.findOne(campaign.organizationId, campaign.whatsappTemplateId as string, db);
      if (!t || t.approvalStatus !== 'approved') throw new BadRequestException({ message: 'The WhatsApp template must be approved before sending', details: { field } });
    }
  }
}
