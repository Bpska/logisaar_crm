import { ConflictException, GoneException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { DealsRepository } from '../deals/deals.repository';
import { StorageService } from '../files/storage/storage.service';
import { InvoicesService } from '../invoices/invoices.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectProgressService } from '../projects/projects.progress';
import { OrganizationRepository } from '../settings/settings.repository';
import { normalizeChecklist, parseChecklist } from '../tasks/checklist';
import { parseMilestoneBlueprints } from '../templates/templates.mapper';
import { UsersRepository } from '../users/users.repository';
import type { AcceptProposalDto, ProposalAcceptResultDto, PublicProposalDto, RejectProposalDto } from './dto/proposal.dto';
import { ProposalAcceptanceRepository } from './proposal-acceptance.repository';
import { isProposalExpired, proposalPlaceOfSupplyCode, toPublicProposalDto } from './proposals.mapper';
import { renderProposalPdf } from './proposals.pdf';
import { ProposalsRepository } from './proposals.repository';
import type { ProposalRow } from './proposals.repository';

const DAY_MS = 86_400_000;
const addDays = (base: Date, days: number): Date => new Date(base.getTime() + days * DAY_MS);

/** Audit / activity rows written from the public link carry a NULL actor (the client is not a user). */
export function publicActor(organizationId: string): RequestUser {
  return { id: null, organizationId } as unknown as RequestUser;
}

/** Event emitted after an acceptance has committed, for other modules (automations, notifications) to react to. */
export const PROPOSAL_ACCEPTED_EVENT = 'proposal.accepted';
export interface ProposalAcceptedEvent {
  organizationId: string;
  proposalId: string;
  number: string;
  clientId: string;
  dealId: string | null;
  projectId: string;
  invoiceId: string;
  acceptedByName: string;
  acceptedByEmail: string;
  total: string;
}

export interface ViewerInfo {
  ip: string | null;
  userAgent: string | null;
}

/** Statuses from which a viewer can still respond. */
const RESPONDABLE = new Set(['sent', 'viewed']);

/**
 * Pure: the status a share-link view moves the proposal to. `sent` -> `viewed` on the first
 * view; past `validUntil` an open proposal becomes `expired`; anything else is unchanged.
 */
export function statusAfterView(row: Pick<ProposalRow, 'status' | 'validUntil'>, now: Date): ProposalRow['status'] {
  if (RESPONDABLE.has(row.status) && isProposalExpired(row, now)) return 'expired';
  if (row.status === 'sent') return 'viewed';
  return row.status;
}

/**
 * The unauthenticated surface behind /public/proposals/:token. The raw share token is the
 * only credential; drafts and deleted proposals are never served.
 */
@Injectable()
export class ProposalsPublicService {
  private readonly logger = new Logger(ProposalsPublicService.name);

  constructor(
    private readonly proposals: ProposalsRepository,
    private readonly acceptance: ProposalAcceptanceRepository,
    private readonly deals: DealsRepository,
    private readonly users: UsersRepository,
    private readonly orgs: OrganizationRepository,
    private readonly invoices: InvoicesService,
    private readonly progress: ProjectProgressService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly activity: ActivityLogService,
    private readonly tx: TransactionService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  /** Records a view (proposal_views + counter), moves sent -> viewed (or -> expired) and returns the public projection. */
  async view(token: string, viewer: ViewerInfo): Promise<PublicProposalDto> {
    const found = await this.load(token);
    const orgId = found.organizationId;
    const now = new Date();
    const { row, firstView } = await this.tx.run(async (db) => {
      await this.proposals.recordView(orgId, found.id, { ip: viewer.ip, userAgent: viewer.userAgent?.slice(0, 500) ?? null }, db);
      const next = statusAfterView(found, now);
      if (next !== found.status) {
        const after = await this.proposals.update(orgId, found.id, { status: next, ...(next === 'viewed' ? { viewedAt: now } : {}) }, db);
        await this.audit.record({ actor: publicActor(orgId), action: 'update', entityType: 'proposal', entityId: found.id, before: found, after }, db);
        return { row: after, firstView: next === 'viewed' };
      }
      return { row: await this.proposals.findOneOrFail(orgId, found.id, db), firstView: false };
    });
    if (firstView) await this.notify(row, 'proposal_viewed', `${row.client?.name ?? row.lead?.companyName ?? row.lead?.name ?? 'The client'} viewed ${row.number}`);
    return toPublicProposalDto(row, await this.orgs.findOrFail(orgId), now);
  }

  /**
   * Typed-name e-acceptance. One transaction: lock the proposal, resolve (or create) the client,
   * create the project (from the matching template, else blank) and the first invoice (draft,
   * from the proposal lines), mark the linked deal won and the proposal accepted with the signer's
   * name / email / IP / user agent. Emits `proposal.accepted` after commit.
   */
  async accept(token: string, dto: AcceptProposalDto, viewer: ViewerInfo): Promise<ProposalAcceptResultDto> {
    const found = await this.load(token);
    const orgId = found.organizationId;
    const actor = publicActor(orgId);
    const now = new Date();

    const result = await this.tx.run(
      async (db) => {
        await this.proposals.lock(orgId, found.id, db);
        const before = await this.proposals.findOneOrFail(orgId, found.id, db);
        this.assertRespondable(before, now);
        if (before.items.length === 0) throw new ConflictException({ message: 'This proposal has no line items', details: { status: before.status } });

        const clientId = await this.resolveClient(before, dto, db);
        const project = await this.createProject(before, clientId, now, db);
        const invoice = await this.invoices.insert(
          orgId,
          before.createdById,
          {
            clientId,
            projectId: project.id,
            issueDate: now,
            currency: before.currency,
            placeOfSupply: proposalPlaceOfSupplyCode(before),
            notes: `First invoice for accepted proposal ${before.number} (${before.title}).`,
            terms: before.terms,
            items: before.items.map((i) => ({
              description: i.description,
              hsnSac: i.hsnSac,
              quantity: i.quantity.toFixed(2),
              unitPrice: i.unitPrice.toFixed(2),
              discount: i.discount.toFixed(2),
              taxRate: i.taxRate.toFixed(2),
              serviceId: i.serviceId,
            })),
          },
          db,
        );
        await this.audit.record({ actor, action: 'create', entityType: 'invoice', entityId: invoice.id, after: invoice }, db);

        const dealId = await this.markDealWon(before, clientId, now, db);

        const after = await this.proposals.update(
          orgId,
          before.id,
          {
            status: 'accepted',
            acceptedAt: now,
            rejectedAt: null,
            rejectionReason: null,
            acceptedByName: dto.name,
            acceptedByEmail: dto.email.toLowerCase(),
            acceptedIp: viewer.ip,
            acceptedUserAgent: viewer.userAgent?.slice(0, 500) ?? null,
            acceptedProjectId: project.id,
            acceptedInvoiceId: invoice.id,
            clientId,
          },
          db,
        );
        await this.audit.record({ actor, action: 'update', entityType: 'proposal', entityId: before.id, before, after }, db);
        await this.activity.log(
          {
            actor: null,
            organizationId: orgId,
            entityType: 'client',
            entityId: clientId,
            action: 'proposal.accepted',
            description: `${dto.name} accepted proposal ${before.number}; project and first invoice created`,
            metadata: { proposalId: before.id, projectId: project.id, invoiceId: invoice.id, dealId, ip: viewer.ip },
          },
          db,
        );
        return { after, clientId, projectId: project.id, invoiceId: invoice.id, dealId };
      },
      { timeout: 30_000 },
    );

    const event: ProposalAcceptedEvent = {
      organizationId: orgId,
      proposalId: result.after.id,
      number: result.after.number,
      clientId: result.clientId,
      dealId: result.dealId,
      projectId: result.projectId,
      invoiceId: result.invoiceId,
      acceptedByName: dto.name,
      acceptedByEmail: dto.email.toLowerCase(),
      total: result.after.total.toFixed(2),
    };
    this.events?.emit(PROPOSAL_ACCEPTED_EVENT, event);
    await this.notify(result.after, 'proposal_accepted', `${dto.name} accepted ${result.after.number}`);
    const org = await this.orgs.findOrFail(orgId);
    const publicDto = toPublicProposalDto(result.after, org, now);
    await this.archiveSignedPdf(result.after, publicDto);
    return { proposal: publicDto, projectId: result.projectId, invoiceId: result.invoiceId, dealId: result.dealId };
  }

  /** "Request changes": moves the proposal to rejected with the viewer's reason. */
  async reject(token: string, dto: RejectProposalDto): Promise<PublicProposalDto> {
    const found = await this.load(token);
    const orgId = found.organizationId;
    const now = new Date();
    const after = await this.tx.run(async (db) => {
      await this.proposals.lock(orgId, found.id, db);
      const before = await this.proposals.findOneOrFail(orgId, found.id, db);
      this.assertRespondable(before, now);
      const row = await this.proposals.update(orgId, before.id, { status: 'rejected', rejectedAt: now, rejectionReason: dto.reason?.trim() || null }, db);
      await this.audit.record({ actor: publicActor(orgId), action: 'update', entityType: 'proposal', entityId: before.id, before, after: row }, db);
      return row;
    });
    await this.notify(after, 'system', `Changes requested on ${after.number}${dto.reason ? `: ${dto.reason.slice(0, 140)}` : ''}`);
    return toPublicProposalDto(after, await this.orgs.findOrFail(orgId), now);
  }

  async pdf(token: string): Promise<{ buffer: Buffer; filename: string }> {
    const row = await this.load(token);
    const dto = toPublicProposalDto(row, await this.orgs.findOrFail(row.organizationId));
    return { buffer: await renderProposalPdf(dto, { acceptedByEmail: row.acceptedByEmail, acceptedIp: row.acceptedIp }), filename: `${row.number}.pdf` };
  }

  // ----- Internals -----------------------------------------------------------------

  private async load(token: string): Promise<ProposalRow> {
    const row = token && token.length <= 128 ? await this.proposals.findByShareToken(token) : null;
    if (!row || row.status === 'draft') throw new NotFoundException({ message: 'This proposal link is not valid', details: { token: 'invalid' } });
    return row;
  }

  private assertRespondable(row: ProposalRow, now: Date): void {
    if (row.status === 'accepted') throw new ConflictException({ message: 'This proposal has already been accepted', details: { status: row.status } });
    if (row.status === 'rejected') throw new ConflictException({ message: 'Changes were requested on this proposal; ask for a revised version', details: { status: row.status } });
    if (isProposalExpired(row, now)) throw new GoneException({ message: 'This proposal has expired', details: { validUntil: row.validUntil?.toISOString() ?? null } });
    if (!RESPONDABLE.has(row.status)) throw new ConflictException({ message: `A ${row.status} proposal cannot be accepted`, details: { status: row.status } });
  }

  /** Proposal client, else the deal's, else the lead's converted client, else a new client (from the lead or the signer). */
  private async resolveClient(row: ProposalRow, dto: AcceptProposalDto, db: Db): Promise<string> {
    const existing = row.clientId ?? row.deal?.clientId ?? row.lead?.convertedClientId ?? null;
    if (existing) return existing;
    const orgId = row.organizationId;
    const managerId = row.deal?.ownerId && (await this.users.isAssignableStaff(orgId, row.deal.ownerId, db)) ? row.deal.ownerId : null;
    const created = await this.acceptance.createClient(
      orgId,
      {
        name: row.lead?.companyName || row.lead?.name || dto.name,
        email: row.lead?.email ?? dto.email.toLowerCase(),
        phone: row.lead?.phone ?? null,
        accountManagerId: managerId,
        status: 'onboarding',
      },
      db,
    );
    await this.audit.record({ actor: publicActor(orgId), action: 'create', entityType: 'client', entityId: created.id, after: created }, db);
    if (row.leadId) await this.acceptance.markLeadConverted(orgId, row.leadId, created.id, db);
    return created.id;
  }

  /** Project from the template matching the proposal's service (first line with a service, else the deal's service type); blank otherwise. */
  private async createProject(row: ProposalRow, clientId: string, start: Date, db: Db): Promise<{ id: string }> {
    const orgId = row.organizationId;
    const serviceIds = [...new Set(row.items.map((i) => i.serviceId).filter((s): s is string => !!s))];
    const template = await this.acceptance.findTemplate(orgId, serviceIds, row.deal?.serviceType ?? null, db);
    const serviceId = serviceIds[0] ?? template?.serviceId ?? (row.deal?.serviceType ? await this.acceptance.serviceIdOfType(orgId, row.deal.serviceType, db) : null);
    const candidate = row.deal?.ownerId ?? row.createdById;
    const managerId = candidate && (await this.users.isAssignableStaff(orgId, candidate, db)) ? candidate : null;

    const project = await this.acceptance.createProject(
      orgId,
      {
        clientId,
        serviceId,
        templateId: template?.id ?? null,
        managerId,
        name: row.title.slice(0, 200),
        description: template?.description ?? `Created from accepted proposal ${row.number}.`,
        status: 'planning',
        startDate: start,
        dueDate: template?.durationDays ? addDays(start, template.durationDays) : null,
        budget: row.subtotal.sub(row.discountTotal),
      },
      db,
    );
    if (managerId) await this.acceptance.addProjectMember(orgId, project.id, managerId, db);

    if (template) {
      const milestoneIds = new Map<string, string>();
      let position = 0;
      const ensureMilestone = async (name: string, offsetDays: number): Promise<string> => {
        const known = milestoneIds.get(name);
        if (known) return known;
        const m = await this.acceptance.createMilestone(orgId, { projectId: project.id, name, position: position++, dueDate: addDays(start, offsetDays) }, db);
        milestoneIds.set(name, m.id);
        return m.id;
      };
      for (const bp of parseMilestoneBlueprints(template.milestones)) await ensureMilestone(bp.name, bp.offsetDays);
      const rows: Omit<Prisma.TaskCreateManyInput, 'organizationId' | 'projectId'>[] = [];
      for (const [index, t] of template.templateTasks.entries()) {
        rows.push({
          milestoneId: t.milestoneName ? await ensureMilestone(t.milestoneName, t.dueOffsetDays) : null,
          title: t.title,
          description: t.description,
          priority: t.priority,
          estimateHours: t.estimateHours,
          dueDate: addDays(start, t.dueOffsetDays),
          checklist: normalizeChecklist(parseChecklist(t.checklist).map((c) => ({ text: c.text, done: false }))) as unknown as Prisma.InputJsonValue,
          labels: t.labels,
          position: (index + 1) * 1000,
          createdById: managerId,
        });
      }
      await this.acceptance.createTasks(orgId, project.id, rows, db);
      await this.progress.recalculate(orgId, project.id, db);
    }
    await this.audit.record({ actor: publicActor(orgId), action: 'create', entityType: 'project', entityId: project.id, after: project }, db);
    return project;
  }

  /** Linked deal -> won (moved to the pipeline's won stage when there is one). Returns the deal id. */
  private async markDealWon(row: ProposalRow, clientId: string, now: Date, db: Db): Promise<string | null> {
    if (!row.dealId) return null;
    const orgId = row.organizationId;
    const before = await this.deals.findOne(orgId, row.dealId, db);
    if (!before) return null;
    if (before.status === 'won' && before.clientId) return before.id;
    const wonStage = await this.deals.findWonStage(orgId, before.pipelineId, db);
    const data: Prisma.DealUncheckedUpdateInput = {
      status: 'won',
      wonAt: before.wonAt ?? now,
      probability: 100,
      lostAt: null,
      lostReason: null,
      clientId: before.clientId ?? clientId,
    };
    if (wonStage && wonStage.id !== before.stageId) {
      data.stageId = wonStage.id;
      data.position = await this.deals.nextPosition(orgId, wonStage.id, db);
    }
    const after = await this.deals.update(orgId, before.id, data, db);
    await this.audit.record({ actor: publicActor(orgId), action: 'update', entityType: 'deal', entityId: before.id, before, after }, db);
    return before.id;
  }

  private async notify(row: ProposalRow, type: 'proposal_viewed' | 'proposal_accepted' | 'system', title: string): Promise<void> {
    for (const userId of this.acceptance.recipients(row.createdById, row.deal?.ownerId)) {
      try {
        await this.notifications.create({ organizationId: row.organizationId, userId, type, title, link: `/proposals/${row.id}`, entityType: 'proposal', entityId: row.id });
      } catch (e) {
        this.logger.warn(`Proposal notification failed: ${(e as Error).message}`);
      }
    }
  }

  /** Best effort: stores the signed PDF and records its storage key on the proposal. */
  private async archiveSignedPdf(row: ProposalRow, dto: PublicProposalDto): Promise<void> {
    try {
      const key = `proposals/${row.organizationId}/${row.id}/${row.number}-accepted.pdf`;
      await this.storage.put(key, await renderProposalPdf(dto, { acceptedByEmail: row.acceptedByEmail, acceptedIp: row.acceptedIp }), 'application/pdf');
      await this.proposals.update(row.organizationId, row.id, { pdfStorageKey: key });
    } catch (e) {
      this.logger.warn(`Could not archive the signed PDF of ${row.number}: ${(e as Error).message}`);
    }
  }
}
