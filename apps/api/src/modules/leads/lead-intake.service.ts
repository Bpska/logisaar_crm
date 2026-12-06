import { Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import type { LeadActivityType } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { NotificationsService } from '../notifications/notifications.service';
import { LeadAssignmentService } from './lead-assignment.service';
import { LeadScoringService } from './lead-scoring.service';
import type { MappedLeadInput } from './lib/import-parse';
import type { InboundLead } from './lib/inbound-fields';
import { toLeadDto } from './leads.mapper';
import type { LeadRow } from './leads.repository';
import { LeadActivitiesRepository, LeadsRepository } from './leads.repository';

export interface IntakeOptions {
  /** Staff user responsible (import), or null for public webhooks. */
  actor: RequestUser | null;
  activityType: LeadActivityType;
  activityTitle: string;
  metadata?: Record<string, unknown>;
  /** Explicit owner; skips auto-assignment. */
  ownerId?: string | null;
  /** Notify the owner in-app (default true). */
  notify?: boolean;
}

/**
 * Shared creation path for leads that arrive in bulk or from outside (CSV import, website / Meta /
 * Google webhooks): create + capture activity + auto-assign + score in one transaction, then emit
 * `lead.created` (automations) and notify the owner after commit.
 */
@Injectable()
export class LeadIntakeService {
  private readonly logger = new Logger(LeadIntakeService.name);

  constructor(
    private readonly leads: LeadsRepository,
    private readonly activities: LeadActivitiesRepository,
    private readonly assignment: LeadAssignmentService,
    private readonly scoring: LeadScoringService,
    private readonly audit: AuditService,
    private readonly activityLog: ActivityLogService,
    private readonly notifications: NotificationsService,
    private readonly tx: TransactionService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  async create(orgId: string, input: MappedLeadInput | InboundLead, opts: IntakeOptions): Promise<LeadRow> {
    const { lead, ruleName } = await this.tx.run((db) => this.createInTx(orgId, input, opts, db));
    this.afterCommit(orgId, lead, opts, ruleName);
    return lead;
  }

  async createInTx(orgId: string, input: MappedLeadInput | InboundLead, opts: IntakeOptions, db: Db): Promise<{ lead: LeadRow; ruleName: string | null }> {
    const { notes, ...fields } = input;
    let ownerId = opts.ownerId ?? null;
    let ruleName: string | null = null;
    if (opts.ownerId === undefined) {
      const decision = await this.assignment.resolveOwner(orgId, { source: fields.source, serviceInterest: fields.serviceInterest, estimatedValue: fields.estimatedValue }, db);
      ownerId = decision?.userId ?? null;
      ruleName = decision?.ruleName ?? null;
    }
    const created = await this.leads.create(
      orgId,
      { ...fields, ownerId, estimatedValue: fields.estimatedValue ? new Prisma.Decimal(fields.estimatedValue) : null },
      db,
    );
    await this.activities.create(
      orgId,
      {
        leadId: created.id,
        userId: opts.actor?.id ?? null,
        type: opts.activityType,
        title: opts.activityTitle,
        description: notes,
        metadata: { source: created.source, ...(ruleName ? { assignedByRule: ruleName } : {}), ...(opts.metadata ?? {}) } as Prisma.InputJsonObject,
      },
      db,
    );
    const { lead } = await this.scoring.recalculate(orgId, created, db);
    if (opts.actor) {
      await this.audit.record({ actor: opts.actor, action: 'create', entityType: 'lead', entityId: lead.id, after: lead }, db);
    } else {
      await this.activityLog.log(
        { actor: null, organizationId: orgId, entityType: 'lead', entityId: lead.id, action: 'lead.captured', description: opts.activityTitle, metadata: (opts.metadata ?? {}) as Prisma.InputJsonObject },
        db,
      );
    }
    return { lead, ruleName };
  }

  afterCommit(orgId: string, lead: LeadRow, opts: Pick<IntakeOptions, 'actor' | 'notify' | 'metadata'>, ruleName: string | null): void {
    const dto = toLeadDto(lead);
    this.events?.emit('lead.created', { organizationId: orgId, entityType: 'lead', entityId: lead.id, actorId: opts.actor?.id ?? null, entity: dto, ...(opts.metadata ?? {}) });
    if (lead.ownerId && ruleName) {
      this.events?.emit('lead.assigned', { organizationId: orgId, entityType: 'lead', entityId: lead.id, actorId: null, entity: dto, previous: { ownerId: null } });
    }
    if (lead.ownerId && opts.notify !== false && lead.ownerId !== opts.actor?.id) {
      this.notifications
        .create({
          organizationId: orgId,
          userId: lead.ownerId,
          type: 'lead_assigned',
          title: `New lead assigned: ${lead.name}`,
          body: lead.companyName ?? undefined,
          link: `/leads/${lead.id}`,
          entityType: 'lead',
          entityId: lead.id,
          data: { source: lead.source, ...(ruleName ? { rule: ruleName } : {}) },
        })
        .catch((e: unknown) => this.logger.warn(`Notification for lead ${lead.id} failed: ${(e as Error).message}`));
    }
  }
}
