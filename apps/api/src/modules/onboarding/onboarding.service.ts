import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { OnboardingItemStatus } from '@logisaar/shared-types';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectsRepository } from '../projects/projects.repository';
import { UsersRepository } from '../users/users.repository';
import type { CreateChecklistDto, OnboardingChecklistResponseDto, UpdateOnboardingItemDto } from './dto/onboarding.dto';
import { emptyChecklistDto, toChecklistDto } from './onboarding.mapper';
import { computeChecklistProgress, stageForProgress } from './onboarding.progress';
import type { OnboardingChecklistRow } from './onboarding.repository';
import {
  OnboardingChecklistsRepository,
  OnboardingItemsRepository,
  OnboardingTemplatesRepository,
} from './onboarding.repository';

/** Emitted (when EventEmitterModule is present) the moment a checklist reaches 100%. */
export const CLIENT_ONBOARDING_COMPLETED_EVENT = 'client.onboarding.completed';

const DAY_MS = 86_400_000;

@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly checklists: OnboardingChecklistsRepository,
    private readonly items: OnboardingItemsRepository,
    private readonly templates: OnboardingTemplatesRepository,
    private readonly clients: ClientsRepository,
    private readonly projects: ProjectsRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly activityLog: ActivityLogService,
    private readonly notifications: NotificationsService,
    private readonly tx: TransactionService,
    @Optional() private readonly events?: EventEmitter2,
  ) {}

  /**
   * The client's latest checklist. A client without one gets an empty checklist
   * (200, `id: ''`) so the UI can show its empty state instead of an error.
   * Portal users may only read their own client's checklist.
   */
  async getForClient(user: RequestUser, clientId: string): Promise<OnboardingChecklistResponseDto> {
    if (user.isPortalUser && user.clientId !== clientId) throw new ForbiddenException('Not your onboarding checklist');
    const client = await this.clients.findOneOrFail(user.organizationId, clientId);
    const latest = await this.checklists.findLatestForClient(user.organizationId, clientId);
    return latest ? toChecklistDto(latest) : emptyChecklistDto(clientId, client.onboardingStage);
  }

  /** Creates a checklist for a client from a template (the default one when omitted). */
  async create(user: RequestUser, dto: CreateChecklistDto): Promise<OnboardingChecklistResponseDto> {
    const orgId = user.organizationId;
    const created = await this.tx.run(async (db) => {
      const client = await this.clients.findOneOrFail(orgId, dto.clientId, db);
      const template = dto.templateId
        ? await this.templates.findOneOrFail(orgId, dto.templateId, db)
        : await this.templates.findDefault(orgId, db);
      if (!template) {
        throw new BadRequestException({ message: 'No templateId given and the organization has no default onboarding template', details: { field: 'templateId' } });
      }
      if (dto.projectId) {
        const project = await this.projects.findOne(orgId, dto.projectId, db);
        if (!project || project.clientId !== client.id) {
          throw new BadRequestException({ message: 'projectId not found for this client', details: { field: 'projectId' } });
        }
      }
      const duplicate = await this.checklists.findFirst(orgId, { clientId: client.id, templateId: template.id, projectId: dto.projectId ?? null }, db);
      if (duplicate) {
        throw new ConflictException({ message: 'This client already has a checklist from this template', details: { checklistId: duplicate.id } });
      }

      const now = new Date();
      const checklist = await this.checklists.create(
        orgId,
        {
          clientId: client.id,
          projectId: dto.projectId ?? null,
          templateId: template.id,
          name: dto.name?.trim() || `${client.name} — Onboarding`,
          stage: 'not_started',
          progressPercent: 0,
          startedAt: now,
        },
        db,
      );
      await this.items.createMany(
        orgId,
        template.items.map((it) => ({
          checklistId: checklist.id,
          templateItemId: it.id,
          assigneeId: client.accountManagerId,
          title: it.title,
          description: it.description,
          position: it.position,
          isRequired: it.isRequired,
          requiresClientInput: it.requiresClientInput,
          dueDate: new Date(now.getTime() + it.dueOffsetDays * DAY_MS),
        })),
        db,
      );
      const full = await this.recompute(orgId, checklist.id, db);
      await this.audit.record(
        { actor: user, action: 'create', entityType: 'onboarding_checklist', entityId: checklist.id, after: { ...full, itemCount: full.items.length } },
        db,
      );
      await this.activityLog.log(
        {
          actor: user,
          organizationId: orgId,
          entityType: 'client',
          entityId: client.id,
          action: 'onboarding.checklist_created',
          description: `Onboarding checklist created from "${template.name}"`,
          metadata: { checklistId: checklist.id, templateId: template.id },
        },
        db,
      );
      return full;
    });
    return toChecklistDto(created);
  }

  /** Updates one item, recomputes progress + stage, syncs the client's stage. */
  async updateItem(user: RequestUser, itemId: string, dto: UpdateOnboardingItemDto): Promise<OnboardingChecklistResponseDto> {
    const orgId = user.organizationId;
    const result = await this.tx.run(async (db) => {
      const item = await this.items.findOneOrFail(orgId, itemId, db);
      const checklistBefore = await this.checklists.findOneOrFail(orgId, item.checklistId, db);
      if (dto.assigneeId && !(await this.users.isAssignableStaff(orgId, dto.assigneeId, db))) {
        throw new BadRequestException({ message: 'assigneeId not found', details: { field: 'assigneeId' } });
      }

      const statusChanged = dto.status !== item.status;
      const completing = statusChanged && dto.status === 'completed';
      const updatedItem = await this.items.update(
        orgId,
        itemId,
        {
          status: dto.status,
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(dto.assigneeId !== undefined ? { assigneeId: dto.assigneeId } : {}),
          ...(statusChanged ? { completedAt: completing ? new Date() : null, completedById: completing ? user.id : null } : {}),
        },
        db,
      );
      await this.audit.record(
        { actor: user, action: 'update', entityType: 'onboarding_item', entityId: itemId, before: item, after: updatedItem },
        db,
      );

      const checklistAfter = await this.recompute(orgId, item.checklistId, db);
      if (checklistBefore.progressPercent !== checklistAfter.progressPercent || checklistBefore.stage !== checklistAfter.stage) {
        await this.audit.record(
          { actor: user, action: 'update', entityType: 'onboarding_checklist', entityId: checklistAfter.id, before: checklistBefore, after: checklistAfter },
          db,
        );
      }
      if (statusChanged) {
        await this.activityLog.log(
          {
            actor: user,
            organizationId: orgId,
            entityType: 'client',
            entityId: checklistAfter.clientId,
            action: completing ? 'onboarding.item_completed' : 'onboarding.item_updated',
            description: completing ? updatedItem.title : `${updatedItem.title}: ${item.status} -> ${dto.status}`,
            metadata: { checklistId: checklistAfter.id, itemId, status: dto.status },
          },
          db,
        );
      }
      const client = await this.clients.findOneOrFail(orgId, checklistAfter.clientId, db);
      return { checklistBefore, checklistAfter, itemTitle: updatedItem.title, statusChanged, accountManagerId: client.accountManagerId };
    });

    const { checklistBefore, checklistAfter } = result;
    if (checklistAfter.progressPercent === 100 && checklistBefore.progressPercent < 100) {
      this.events?.emit(CLIENT_ONBOARDING_COMPLETED_EVENT, {
        organizationId: orgId,
        entityType: 'client',
        entityId: checklistAfter.clientId,
        actorId: user.id,
        checklistId: checklistAfter.id,
      });
    }
    if (result.statusChanged && result.accountManagerId && result.accountManagerId !== user.id) {
      await this.notifyManager(orgId, result.accountManagerId, checklistAfter, result.itemTitle, dto.status);
    }
    return toChecklistDto(checklistAfter);
  }

  // ----- Internals ---------------------------------------------------------

  /**
   * Recomputes `progressPercent` / `stage` / timestamps of a checklist from its
   * items and, when it is the client's latest checklist, syncs `clients.onboardingStage`.
   */
  async recompute(orgId: string, checklistId: string, db: Db): Promise<OnboardingChecklistRow> {
    const checklist = await this.checklists.findOneOrFail(orgId, checklistId, db);
    const progress = computeChecklistProgress(await this.items.statuses(orgId, checklistId, db));
    const stage = stageForProgress(progress);
    const updated = await this.checklists.update(
      orgId,
      checklistId,
      {
        progressPercent: progress.percent,
        stage,
        startedAt: checklist.startedAt ?? (progress.started ? new Date() : null),
        completedAt: stage === 'completed' ? (checklist.completedAt ?? new Date()) : null,
      },
      db,
    );
    const latest = await this.checklists.findLatestForClient(orgId, checklist.clientId, db);
    if (latest?.id === checklistId) {
      const client = await this.clients.findOneOrFail(orgId, checklist.clientId, db);
      const clientUpdate: { onboardingStage?: typeof stage; status?: 'active' } = {};
      if (client.onboardingStage !== stage) clientUpdate.onboardingStage = stage;
      // Auto-activate: a client still prospecting/onboarding moves to Active once onboarding completes.
      if (stage === 'completed' && (client.status === 'onboarding' || client.status === 'prospect')) clientUpdate.status = 'active';
      if (Object.keys(clientUpdate).length > 0) await this.clients.update(orgId, client.id, clientUpdate, db);
    }
    return updated;
  }

  private async notifyManager(
    orgId: string,
    userId: string,
    checklist: OnboardingChecklistRow,
    itemTitle: string,
    status: OnboardingItemStatus,
  ): Promise<void> {
    try {
      await this.notifications.create({
        organizationId: orgId,
        userId,
        type: 'onboarding_updated',
        title: `Onboarding: "${itemTitle}" is now ${status.replace('_', ' ')} (${checklist.progressPercent}%)`,
        link: `/clients/${checklist.clientId}`,
        entityType: 'client',
        entityId: checklist.clientId,
      });
    } catch (e) {
      this.logger.warn(`Failed to notify ${userId}: ${(e as Error).message}`);
    }
  }
}
