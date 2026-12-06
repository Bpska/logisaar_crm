import { BadRequestException, ForbiddenException, GoneException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { EmailService } from '../email/email.service';
import type { FileResponseDto } from '../files/dto/file.dto';
import type { UploadedFileLike } from '../files/files.service';
import { FilesService } from '../files/files.service';
import type { CreatePublicLinkDto, OnboardingPublicLinkResponseDto, PublicOnboardingChecklistDto, PublicOnboardingSubmitDto } from './dto/onboarding.dto';
import { OnboardingChecklistsRepository, OnboardingItemsRepository, OnboardingPublicLinksRepository } from './onboarding.repository';
import { OnboardingService } from './onboarding.service';

const DAY_MS = 86_400_000;

/**
 * Secure, no-login links handed to a client so they can complete onboarding items
 * themselves (POST .../public-link generates one; GET/POST under /public/onboarding
 * are unauthenticated and are the only surface that accepts the raw token).
 */
@Injectable()
export class OnboardingPublicLinkService {
  constructor(
    private readonly links: OnboardingPublicLinksRepository,
    private readonly checklists: OnboardingChecklistsRepository,
    private readonly items: OnboardingItemsRepository,
    private readonly clients: ClientsRepository,
    private readonly onboarding: OnboardingService,
    private readonly files: FilesService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly activity: ActivityLogService,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
  ) {}

  private get publicWebUrl(): string {
    return (this.config.get<string>('PUBLIC_WEB_URL') ?? this.config.get<string>('WEB_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  }

  async create(user: RequestUser, clientId: string, dto: CreatePublicLinkDto): Promise<OnboardingPublicLinkResponseDto> {
    const orgId = user.organizationId;
    const checklist = await this.checklists.findLatestForClient(orgId, clientId);
    if (!checklist) throw new BadRequestException({ message: 'This client has no onboarding checklist yet', details: { field: 'clientId' } });

    const token = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + (dto.expiresInDays ?? 7) * DAY_MS);
    const row = await this.tx.run(async (db) => {
      const created = await this.links.create(orgId, { clientId, checklistId: checklist.id, createdById: user.id, token, expiresAt }, db);
      await this.audit.record({ actor: user, action: 'create', entityType: null, entityId: created.id, after: { ...created, token: '[redacted]' } }, db);
      return created;
    });
    return this.toDto(row);
  }

  /** Validates the token and returns what an unauthenticated client may see. */
  async getByToken(token: string): Promise<PublicOnboardingChecklistDto> {
    const link = await this.loadValid(token);
    const [checklist, client] = await Promise.all([
      this.checklists.findOneOrFail(link.organizationId, link.checklistId),
      this.clients.findOneOrFail(link.organizationId, link.clientId),
    ]);
    return {
      clientName: client.name,
      stage: checklist.stage,
      progressPercent: checklist.progressPercent,
      items: checklist.items.map((i) => ({
        id: i.id,
        title: i.title,
        description: i.description,
        status: i.status,
        isRequired: i.isRequired,
        requiresClientInput: i.requiresClientInput,
        dueDate: i.dueDate?.toISOString() ?? null,
      })),
      expiresAt: link.expiresAt.toISOString(),
    };
  }

  /** Marks the listed items completed, recomputes the checklist, and marks the link used. */
  async submit(token: string, dto: PublicOnboardingSubmitDto): Promise<PublicOnboardingChecklistDto> {
    const link = await this.loadValid(token);
    const orgId = link.organizationId;
    await this.tx.run(async (db) => {
      const checklist = await this.checklists.findOneOrFail(orgId, link.checklistId, db);
      const validIds = new Set(checklist.items.map((i) => i.id));
      for (const itemId of dto.completedItemIds) {
        if (!validIds.has(itemId)) continue; // ignore ids that don't belong to this checklist
        await this.items.update(orgId, itemId, { status: 'completed', completedAt: new Date(), notes: dto.notes?.[itemId] ?? undefined }, db);
      }
      await this.onboarding.recompute(orgId, link.checklistId, db);
      await this.links.update(orgId, link.id, { usedAt: link.usedAt ?? new Date() }, db);
      await this.activity.log(
        {
          actor: null,
          organizationId: orgId,
          entityType: 'client',
          entityId: link.clientId,
          action: 'onboarding.client_submitted',
          description: `Client submitted ${dto.completedItemIds.length} onboarding item(s) via a public link`,
          metadata: { checklistId: link.checklistId, itemIds: dto.completedItemIds },
        },
        db,
      );
    });
    return this.getByToken(token);
  }

  /** File attachment from the public form, tied to one onboarding item. */
  async uploadFile(token: string, itemId: string, upload: UploadedFileLike | undefined): Promise<FileResponseDto> {
    const link = await this.loadValid(token);
    const item = await this.items.findOneOrFail(link.organizationId, itemId);
    if (item.checklistId !== link.checklistId) {
      throw new BadRequestException({ message: 'itemId does not belong to this onboarding checklist', details: { field: 'itemId' } });
    }
    return this.files.uploadPublic(link.organizationId, 'onboarding_item', itemId, upload);
  }

  /**
   * Emails every client with a pending, client-input onboarding item due soon or
   * overdue, at most once per `throttleMs` per link. Called by `OnboardingReminderScheduler`.
   */
  async sendDueReminders(withinMs: number, throttleMs: number): Promise<number> {
    const due = await this.links.findDueForReminder(withinMs, throttleMs);
    let sent = 0;
    for (const link of due) {
      if (!link.client.email || link.checklist.items.length === 0) continue;
      const now = Date.now();
      const rows = link.checklist.items
        .map((i) => {
          const overdue = i.dueDate ? i.dueDate.getTime() < now : false;
          return `<li>${i.title}${i.dueDate ? ` — ${overdue ? 'overdue since' : 'due'} ${i.dueDate.toDateString()}` : ''}</li>`;
        })
        .join('');
      const url = `${this.publicWebUrl}/onboarding/${link.token}`;
      const html = `<p>Hi ${link.client.name},</p><p>A few items are still waiting on your onboarding checklist:</p><ul>${rows}</ul><p><a href="${url}">Complete your onboarding</a></p>`;
      const message = await this.email.queueEmail({ organizationId: link.organizationId, userId: null }, { to: link.client.email, subject: 'A few onboarding items are waiting on you', html, clientId: link.clientId });
      await this.email.dispatch(link.organizationId, message.id);
      await this.links.update(link.organizationId, link.id, { lastRemindedAt: new Date() });
      sent++;
    }
    return sent;
  }

  private async loadValid(token: string) {
    const link = await this.links.findByToken(token);
    if (!link || link.deletedAt) throw new ForbiddenException({ message: 'Invalid onboarding link' });
    if (link.expiresAt.getTime() < Date.now()) throw new GoneException({ message: 'This onboarding link has expired' });
    return link;
  }

  private toDto(row: Awaited<ReturnType<OnboardingPublicLinksRepository['create']>>): OnboardingPublicLinkResponseDto {
    return {
      id: row.id,
      clientId: row.clientId,
      checklistId: row.checklistId,
      token: row.token,
      url: `${this.publicWebUrl}/onboarding/${row.token}`,
      expiresAt: row.expiresAt.toISOString(),
      usedAt: row.usedAt?.toISOString() ?? null,
    };
  }
}
