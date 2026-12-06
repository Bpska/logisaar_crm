import { Injectable } from '@nestjs/common';
import type { IntegrationProvider, Prisma, WebhookLog, WebhookStatus } from '@prisma/client';
import { Prisma as PrismaNs } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ----- Assignment rules ------------------------------------------------------

export const ASSIGNMENT_RULE_INCLUDE = {
  targetTeam: { select: { id: true, name: true } },
  targetUser: { select: USER_REF_SELECT },
} as const satisfies Prisma.LeadAssignmentRuleInclude;
export type AssignmentRuleRow = Prisma.LeadAssignmentRuleGetPayload<{ include: typeof ASSIGNMENT_RULE_INCLUDE }>;
export const ASSIGNMENT_RULE_SORTABLE = ['priority', 'name', 'createdAt'] as const satisfies readonly (keyof Prisma.LeadAssignmentRuleOrderByWithRelationInput)[];

@Injectable()
export class LeadAssignmentRulesRepository extends BaseRepository<
  AssignmentRuleRow,
  Prisma.LeadAssignmentRuleWhereInput,
  Prisma.LeadAssignmentRuleUncheckedCreateInput,
  Prisma.LeadAssignmentRuleUncheckedUpdateInput,
  Prisma.LeadAssignmentRuleOrderByWithRelationInput
> {
  protected readonly entityName = 'Assignment rule';
  protected override readonly include = ASSIGNMENT_RULE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.leadAssignmentRule;
  }

  /** Round-robin cursor compare-and-swap; false when another request advanced it first. */
  async advanceCursor(orgId: string, ruleId: string, from: string | null, to: string, db?: Db): Promise<boolean> {
    const { count } = await (db ?? this.prisma).leadAssignmentRule.updateMany({
      where: { id: ruleId, organizationId: orgId, lastAssignedUserId: from },
      data: { lastAssignedUserId: to },
    });
    return count === 1;
  }

  /** Active, non-portal staff in a team (stable order). */
  async activeTeamMemberIds(orgId: string, teamId: string, db?: Db): Promise<string[]> {
    const rows = await (db ?? this.prisma).teamMember.findMany({
      where: { organizationId: orgId, teamId, deletedAt: null, user: { deletedAt: null, status: 'active', isPortalUser: false } },
      select: { userId: true },
      orderBy: { userId: 'asc' },
    });
    return rows.map((r) => r.userId);
  }

  async findTeamIdByName(orgId: string, name: string, db?: Db): Promise<string | null> {
    const t = await (db ?? this.prisma).team.findFirst({ where: { organizationId: orgId, deletedAt: null, name: { equals: name, mode: 'insensitive' } }, select: { id: true } });
    return t?.id ?? null;
  }

  async teamExists(orgId: string, teamId: string, db?: Db): Promise<boolean> {
    return (await (db ?? this.prisma).team.count({ where: { id: teamId, organizationId: orgId, deletedAt: null } })) > 0;
  }
}

// ----- Reminders -------------------------------------------------------------

export const REMINDER_INCLUDE = {
  user: { select: USER_REF_SELECT },
} as const satisfies Prisma.LeadReminderInclude;
export type ReminderRow = Prisma.LeadReminderGetPayload<{ include: typeof REMINDER_INCLUDE }>;
export const REMINDER_SORTABLE = ['dueAt', 'createdAt', 'status'] as const satisfies readonly (keyof Prisma.LeadReminderOrderByWithRelationInput)[];

@Injectable()
export class LeadRemindersRepository extends BaseRepository<
  ReminderRow,
  Prisma.LeadReminderWhereInput,
  Prisma.LeadReminderUncheckedCreateInput,
  Prisma.LeadReminderUncheckedUpdateInput,
  Prisma.LeadReminderOrderByWithRelationInput
> {
  protected readonly entityName = 'Reminder';
  protected override readonly include = REMINDER_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.leadReminder;
  }

  /** Earliest pending due date for the lead (drives leads.next_follow_up_at). */
  async earliestPendingDue(orgId: string, leadId: string, db?: Db): Promise<Date | null> {
    const r = await (db ?? this.prisma).leadReminder.findFirst({
      where: { organizationId: orgId, leadId, status: 'pending', deletedAt: null },
      orderBy: { dueAt: 'asc' },
      select: { dueAt: true },
    });
    return r?.dueAt ?? null;
  }

  /** Cross-tenant job query: pending, past due, not yet flagged. Each row carries its org + lead. */
  findDueForFlagging(now: Date, limit: number) {
    return this.prisma.leadReminder.findMany({
      where: { status: 'pending', deletedAt: null, dueAt: { lt: now }, overdueNotifiedAt: null, lead: { deletedAt: null } },
      orderBy: { dueAt: 'asc' },
      take: limit,
      include: { lead: { select: { id: true, name: true, ownerId: true, companyName: true, status: true } } },
    });
  }

  async markFlagged(id: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.leadReminder.updateMany({ where: { id, overdueNotifiedAt: null }, data: { overdueNotifiedAt: now } });
    return count === 1;
  }
}

// ----- Import batches ----------------------------------------------------------

export const IMPORT_DUPLICATE_INCLUDE = {
  matchedLead: { select: { id: true, name: true, email: true, phone: true, companyName: true, deletedAt: true } },
} as const satisfies Prisma.LeadImportDuplicateInclude;
export type ImportDuplicateRow = Prisma.LeadImportDuplicateGetPayload<{ include: typeof IMPORT_DUPLICATE_INCLUDE }>;
export type ImportBatchRow = Prisma.LeadImportBatchGetPayload<object>;

@Injectable()
export class LeadImportBatchesRepository extends BaseRepository<
  ImportBatchRow,
  Prisma.LeadImportBatchWhereInput,
  Prisma.LeadImportBatchUncheckedCreateInput,
  Prisma.LeadImportBatchUncheckedUpdateInput,
  Prisma.LeadImportBatchOrderByWithRelationInput
> {
  protected readonly entityName = 'Import batch';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.leadImportBatch;
  }
}

@Injectable()
export class LeadImportDuplicatesRepository extends BaseRepository<
  ImportDuplicateRow,
  Prisma.LeadImportDuplicateWhereInput,
  Prisma.LeadImportDuplicateUncheckedCreateInput,
  Prisma.LeadImportDuplicateUncheckedUpdateInput,
  Prisma.LeadImportDuplicateOrderByWithRelationInput
> {
  protected readonly entityName = 'Import duplicate';
  protected override readonly include = IMPORT_DUPLICATE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.leadImportDuplicate;
  }

  /** Minimal projection of every live lead in the org, for the in-memory dedupe index. */
  dedupeCandidates(orgId: string, db?: Db) {
    return (db ?? this.prisma).lead.findMany({
      where: { organizationId: orgId, deletedAt: null },
      select: { id: true, name: true, email: true, phone: true, companyName: true },
      take: 50_000,
    });
  }
}

// ----- Lead webhooks ledger ------------------------------------------------------

export type LeadWebhookProvider = Extract<IntegrationProvider, 'website_form' | 'meta_leadgen' | 'google_leadgen'>;

/** webhooks_log access keyed by (provider, eventId): the idempotency guarantee for lead webhooks. */
@Injectable()
export class LeadWebhookLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async begin(input: {
    provider: LeadWebhookProvider;
    organizationId: string | null;
    eventId: string;
    eventType: string;
    payload: Prisma.InputJsonValue;
    headers: Prisma.InputJsonValue;
    signatureValid: boolean;
  }): Promise<{ log: WebhookLog; duplicate: boolean }> {
    try {
      const log = await this.prisma.webhookLog.create({ data: { status: 'processing', attempts: 1, ...input } });
      return { log, duplicate: false };
    } catch (e) {
      if (!(e instanceof PrismaNs.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    }
    const existing = await this.prisma.webhookLog.findFirstOrThrow({ where: { provider: input.provider, eventId: input.eventId } });
    if (existing.status !== 'failed') return { log: existing, duplicate: true };
    const { count } = await this.prisma.webhookLog.updateMany({
      where: { id: existing.id, status: 'failed' },
      data: { status: 'processing', attempts: { increment: 1 }, error: null },
    });
    return { log: existing, duplicate: count === 0 };
  }

  async finish(id: string, status: Extract<WebhookStatus, 'processed' | 'failed' | 'ignored'>, error?: string): Promise<void> {
    await this.prisma.webhookLog.update({ where: { id }, data: { status, error: error?.slice(0, 1000) ?? null, processedAt: status === 'failed' ? null : new Date() } });
  }

  /** `?org=<slug>` routing, else the oldest live organization (single-tenant default). */
  async resolveOrganizationId(slug?: string): Promise<string | null> {
    const org = await this.prisma.organization.findFirst({
      where: { deletedAt: null, ...(slug ? { slug } : {}) },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return org?.id ?? null;
  }
}
