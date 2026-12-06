import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { AutomationTrigger, EntityType, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { NotificationsService } from '../notifications/notifications.service';
import { QUEUE_NAMES } from '../queue/queue.constants';
import { QueueService } from '../queue/queue.service';
import { AutomationActionsService } from './automation-actions.service';
import type { AutomationEventPayload, AutomationJobData } from './automation.types';
import { EVENT_TRIGGERS } from './automation.types';
import { toAutomationDto, toAutomationRunDto } from './automations.mapper';
import { AUTOMATION_ENTITY_TABLES, AUTOMATION_RUN_SORTABLE, AUTOMATION_SEARCH_FIELDS, AUTOMATION_SORTABLE, AutomationRunsRepository, AutomationsRepository } from './automations.repository';
import type {
  AutomationResponseDto,
  AutomationRunResponseDto,
  CreateAutomationDto,
  ListAutomationRunsQueryDto,
  ListAutomationsQueryDto,
  UpdateAutomationDto,
} from './dto/automation.dto';
import type { AutomationAction } from './lib/actions';
import { validateActions } from './lib/actions';
import { listActionTypeCatalogue, listTriggerCatalogue } from './lib/catalogue';
import { evaluateConditions, validateConditions } from './lib/conditions';

export function buildAutomationFilters(query: ListAutomationsQueryDto): Prisma.AutomationWhereInput {
  const and: Prisma.AutomationWhereInput[] = [];
  const search = buildSearchWhere(query.q, AUTOMATION_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.trigger) and.push({ trigger: { in: query.trigger } });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  return and.length ? { AND: and } : {};
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Automation CRUD plus the rule engine. Domain events (`lead.created`, `task.completed`,
 * `invoice.overdue`, `client.onboarding.completed`, ...) are matched against active automations of the
 * tenant; matching runs are recorded in `automation_runs` and executed through the `automations` queue
 * (inline when Redis is off).
 */
@Injectable()
export class AutomationsService {
  private readonly logger = new Logger(AutomationsService.name);

  constructor(
    private readonly automations: AutomationsRepository,
    private readonly runs: AutomationRunsRepository,
    private readonly actions: AutomationActionsService,
    private readonly notifications: NotificationsService,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Builder catalogues --------------------------------------------------
  // Static metadata derived from the same enums/validators the engine checks against (lib/catalogue.ts),
  // so the no-code builder UI never offers a trigger field or action param the engine would reject.

  listTriggers() {
    return listTriggerCatalogue();
  }

  listActionTypes() {
    return listActionTypeCatalogue();
  }

  // ----- CRUD --------------------------------------------------------------

  async list(user: RequestUser, query: ListAutomationsQueryDto): Promise<PaginatedResponse<AutomationResponseDto>> {
    const { rows, total } = await this.automations.findPage(user.organizationId, {
      where: buildAutomationFilters(query),
      ...buildListArgs(query, { sortable: AUTOMATION_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toAutomationDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<AutomationResponseDto> {
    return toAutomationDto(await this.automations.findOneOrFail(user.organizationId, id));
  }

  async listRuns(user: RequestUser, id: string, query: ListAutomationRunsQueryDto): Promise<PaginatedResponse<AutomationRunResponseDto>> {
    await this.automations.findOneOrFail(user.organizationId, id);
    const and: Prisma.AutomationRunWhereInput[] = [{ automationId: id }];
    if (query.status) and.push({ status: { in: query.status } });
    if (query.entityId) and.push({ entityId: query.entityId });
    const { rows, total } = await this.runs.findPage(user.organizationId, {
      where: { AND: and },
      ...buildListArgs(query, { sortable: AUTOMATION_RUN_SORTABLE, defaultSort: '-createdAt' }),
    });
    return paginate(rows.map(toAutomationRunDto), total, query);
  }

  create(user: RequestUser, dto: CreateAutomationDto): Promise<AutomationResponseDto> {
    this.assertDefinition(dto.conditions, dto.actions);
    return this.tx.run(async (db) => {
      const row = await this.automations.create(
        user.organizationId,
        {
          name: dto.name,
          description: dto.description ?? null,
          trigger: dto.trigger,
          conditions: (dto.conditions ?? {}) as Prisma.InputJsonObject,
          actions: dto.actions.map((a) => ({ type: a.type, params: a.params ?? {} })) as unknown as Prisma.InputJsonArray,
          isActive: dto.isActive ?? true,
          createdById: user.id,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'automation', entityId: row.id, after: row }, db);
      return toAutomationDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateAutomationDto): Promise<AutomationResponseDto> {
    if (dto.conditions !== undefined || dto.actions !== undefined) this.assertDefinition(dto.conditions, dto.actions ?? undefined, dto.actions === undefined);
    return this.tx.run(async (db) => {
      const before = await this.automations.findOneOrFail(user.organizationId, id, db);
      const { conditions, actions, ...rest } = dto;
      const after = await this.automations.update(
        user.organizationId,
        id,
        {
          ...rest,
          ...(conditions !== undefined ? { conditions: conditions as Prisma.InputJsonObject } : {}),
          ...(actions !== undefined ? { actions: actions.map((a) => ({ type: a.type, params: a.params ?? {} })) as unknown as Prisma.InputJsonArray } : {}),
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'update', entityType: 'automation', entityId: id, before, after }, db);
      return toAutomationDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.automations.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'automation', entityId: id, before }, db);
    });
  }

  private assertDefinition(conditions: unknown, actions: unknown, skipActions = false): void {
    const errors = [...validateConditions(conditions), ...(skipActions ? [] : validateActions(actions))];
    if (errors.length) throw new BadRequestException({ message: 'Invalid automation definition', details: errors.map((message) => ({ message })) });
  }

  // ----- Event listeners ---------------------------------------------------

  @OnEvent('lead.created', { async: true })
  onLeadCreated(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['lead.created'], p);
  }

  @OnEvent('lead.status_changed', { async: true })
  onLeadStatusChanged(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['lead.status_changed'], p);
  }

  @OnEvent('lead.assigned', { async: true })
  onLeadAssigned(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['lead.assigned'], p);
  }

  @OnEvent('lead.overdue', { async: true })
  onLeadOverdue(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['lead.overdue'], p);
  }

  @OnEvent('task.completed', { async: true })
  onTaskCompleted(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['task.completed'], p);
  }

  @OnEvent('invoice.overdue', { async: true })
  onInvoiceOverdue(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['invoice.overdue'], p);
  }

  @OnEvent('client.onboarding.completed', { async: true })
  onOnboardingCompleted(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['client.onboarding.completed'], p);
  }

  @OnEvent('message.received', { async: true })
  onMessageReceived(p: AutomationEventPayload): Promise<void> {
    return this.dispatch(EVENT_TRIGGERS['message.received'], p);
  }

  /**
   * Matches the event against the tenant's active automations for the trigger and starts a run for each.
   * Never throws: automation failures must not affect the code path that emitted the event.
   */
  async dispatch(trigger: AutomationTrigger, payload: AutomationEventPayload): Promise<void> {
    try {
      const orgId = payload?.organizationId;
      if (!orgId) return;
      const matching = await this.automations.findMany(orgId, { where: { trigger, isActive: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      if (matching.length === 0) return;

      const { organizationId: _org, entityType: rawType, entityId: rawId, actorId: _actor, entity: snapshot, previous: _prev, ...extra } = payload;
      const typeName = rawType ?? (payload.invoiceId ? 'invoice' : undefined);
      const idValue = rawId ?? payload.invoiceId;
      const entityType = (typeName && typeName in AUTOMATION_ENTITY_TABLES ? typeName : null) as EntityType | null;
      const entityId = typeof idValue === 'string' && UUID.test(idValue) ? idValue : null;
      // Events without a snapshot get the stored record, overlaid with their own fields (balanceDue, ...).
      const entity = snapshot ?? { ...(await this.automations.loadEntity(orgId, entityType, entityId)), ...extra };
      const previous = payload.previous ?? {};

      for (const automation of matching) {
        try {
          await this.startRun(automation.id, automation.conditions, {
            organizationId: orgId,
            trigger,
            entityType,
            entityId,
            actorId: payload.actorId ?? null,
            entity,
            previous,
          });
        } catch (e) {
          this.logger.error(`Automation ${automation.id} could not start: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      this.logger.error(`Automation dispatch for ${trigger} failed: ${(e as Error).message}`);
    }
  }

  private async startRun(
    automationId: string,
    conditions: unknown,
    base: Omit<AutomationJobData, 'runId' | 'automationId'>,
  ): Promise<void> {
    const { organizationId: orgId } = base;
    const matches = evaluateConditions(conditions, { entity: base.entity, previous: base.previous, actor: { id: base.actorId } });
    const run = await this.runs.create(orgId, {
      automationId,
      status: matches ? 'pending' : 'skipped',
      entityType: base.entityType,
      entityId: base.entityId,
      ...(matches ? {} : { finishedAt: new Date(), result: { reason: 'conditions_not_met' } }),
    });
    if (!matches) return;
    const job: AutomationJobData = { ...base, entity: { ...base.entity }, previous: { ...base.previous }, runId: run.id, automationId };
    const jobId = await this.queue.add(QUEUE_NAMES.automations, 'run', job, { jobId: `automation-${run.id}`, attempts: 1 });
    if (jobId === null) await this.executeRun(job);
  }

  /** Worker entry point (queue processor or inline). Idempotent: only a `pending` run is executed. */
  async executeRun(job: AutomationJobData): Promise<void> {
    const orgId = job.organizationId;
    if (!(await this.runs.claim(orgId, job.runId))) return;
    const automation = await this.automations.findOne(orgId, job.automationId);
    const outputs: Record<string, unknown>[] = [];
    let error: string | null = null;

    if (!automation) {
      error = 'Automation no longer exists';
    } else {
      const list = (Array.isArray(automation.actions) ? automation.actions : []) as unknown as AutomationAction[];
      for (const action of list) {
        try {
          outputs.push({ type: action.type, ok: true, ...(await this.actions.execute(action, job)) });
        } catch (e) {
          error = `${action.type}: ${(e as Error).message}`;
          outputs.push({ type: action.type, ok: false, error: (e as Error).message });
          break; // later actions may depend on this one
        }
      }
    }

    const assignedTo = [...outputs].reverse().find((o) => typeof o.assignedTo === 'string')?.assignedTo;
    await this.runs.update(orgId, job.runId, {
      status: error ? 'failed' : 'succeeded',
      finishedAt: new Date(),
      error,
      result: { ...(assignedTo ? { assignedTo } : {}), actions: outputs } as Prisma.InputJsonObject,
    });
    if (automation) {
      await this.automations.update(orgId, automation.id, { runCount: { increment: 1 }, lastRunAt: new Date() }).catch(() => undefined);
      if (error && automation.createdById) {
        await this.notifications
          .create({
            organizationId: orgId,
            userId: automation.createdById,
            type: 'automation_failed',
            title: `Automation "${automation.name}" failed`,
            body: error,
            link: '/automations',
            entityType: 'automation',
            entityId: automation.id,
            data: { runId: job.runId },
          })
          .catch(() => undefined);
      }
    }
  }
}
