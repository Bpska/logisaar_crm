import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { LeadAssignmentConditions, PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { jsonObject } from '../../common/mapping/serialize';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { UsersRepository } from '../users/users.repository';
import type {
  AssignmentRuleResponseDto,
  CreateAssignmentRuleDto,
  ListAssignmentRulesQueryDto,
  UpdateAssignmentRuleDto,
} from './dto/lead-capture.dto';
import { toAssignmentRuleDto } from './lead-capture.mapper';
import { ASSIGNMENT_RULE_SORTABLE, LeadAssignmentRulesRepository } from './lead-capture.repository';
import type { AssignableLead } from './lib/assignment';
import { matchesConditions, nextRoundRobin } from './lib/assignment';

export const DEFAULT_ROUND_ROBIN_TEAM = 'Sales';

export interface AssignmentDecision {
  userId: string;
  ruleId: string;
  ruleName: string;
}

/**
 * Auto-assignment engine + rule CRUD. Rules run in priority order; the first active rule whose
 * conditions match decides. `rule` assigns its fixed user (or round-robins its team); `round_robin`
 * cycles through active members of its team (default: the "Sales" team). No rules = no auto-assign.
 */
@Injectable()
export class LeadAssignmentService {
  private readonly logger = new Logger(LeadAssignmentService.name);

  constructor(
    private readonly rules: LeadAssignmentRulesRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Engine ----------------------------------------------------------------

  async resolveOwner(orgId: string, lead: AssignableLead, db?: Db): Promise<AssignmentDecision | null> {
    const active = await this.rules.findMany(orgId, { where: { isActive: true }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] }, db);
    for (const rule of active) {
      if (!matchesConditions(jsonObject(rule.conditions) as LeadAssignmentConditions, lead)) continue;
      if (rule.strategy === 'rule' && rule.targetUserId) {
        if (await this.users.isAssignableStaff(orgId, rule.targetUserId, db)) return { userId: rule.targetUserId, ruleId: rule.id, ruleName: rule.name };
        continue;
      }
      const teamId = rule.targetTeamId ?? (await this.rules.findTeamIdByName(orgId, DEFAULT_ROUND_ROBIN_TEAM, db));
      if (!teamId) continue;
      const picked = await this.roundRobin(orgId, rule.id, teamId, rule.lastAssignedUserId, db);
      if (picked) return { userId: picked, ruleId: rule.id, ruleName: rule.name };
    }
    return null;
  }

  /** Advances the rule's cursor with compare-and-swap (retries when a concurrent request won). */
  private async roundRobin(orgId: string, ruleId: string, teamId: string, last: string | null, db?: Db): Promise<string | null> {
    const pool = await this.rules.activeTeamMemberIds(orgId, teamId, db);
    let cursor = last;
    for (let attempt = 0; attempt < 5; attempt++) {
      const next = nextRoundRobin(pool, cursor);
      if (!next) return null;
      if (await this.rules.advanceCursor(orgId, ruleId, cursor, next, db)) return next;
      cursor = (await this.rules.findOne(orgId, ruleId, db))?.lastAssignedUserId ?? null;
    }
    this.logger.warn(`Round-robin contention on rule ${ruleId}; falling back without cursor update`);
    return nextRoundRobin(pool, cursor);
  }

  // ----- CRUD ------------------------------------------------------------------

  async list(user: RequestUser, query: ListAssignmentRulesQueryDto): Promise<PaginatedResponse<AssignmentRuleResponseDto>> {
    const and: Prisma.LeadAssignmentRuleWhereInput[] = [];
    const search = buildSearchWhere(query.q, ['name'] as const);
    if (search) and.push(search);
    if (query.isActive !== undefined) and.push({ isActive: query.isActive });
    const { rows, total } = await this.rules.findPage(user.organizationId, {
      where: and.length ? { AND: and } : {},
      ...buildListArgs(query, { sortable: ASSIGNMENT_RULE_SORTABLE, defaultSort: 'priority' }),
    });
    return paginate(rows.map(toAssignmentRuleDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<AssignmentRuleResponseDto> {
    return toAssignmentRuleDto(await this.rules.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateAssignmentRuleDto): Promise<AssignmentRuleResponseDto> {
    return this.tx.run(async (db) => {
      await this.assertTargets(user.organizationId, dto, dto.strategy ?? 'round_robin', db);
      const row = await this.rules.create(
        user.organizationId,
        {
          name: dto.name.trim(),
          strategy: dto.strategy ?? 'round_robin',
          priority: dto.priority ?? 100,
          isActive: dto.isActive ?? true,
          conditions: { ...(dto.conditions ?? {}) } as Prisma.InputJsonObject,
          targetTeamId: dto.targetTeamId ?? null,
          targetUserId: dto.targetUserId ?? null,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'assignment_rule.create', entityType: null, entityId: row.id, after: row }, db);
      return toAssignmentRuleDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateAssignmentRuleDto): Promise<AssignmentRuleResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.rules.findOneOrFail(user.organizationId, id, db);
      await this.assertTargets(user.organizationId, dto, dto.strategy ?? before.strategy, db, before.targetUserId);
      const after = await this.rules.update(
        user.organizationId,
        id,
        {
          name: dto.name?.trim(),
          strategy: dto.strategy,
          priority: dto.priority,
          isActive: dto.isActive,
          conditions: dto.conditions ? ({ ...dto.conditions } as Prisma.InputJsonObject) : undefined,
          targetTeamId: dto.targetTeamId,
          targetUserId: dto.targetUserId,
        },
        db,
      );
      await this.audit.record({ actor: user, action: 'assignment_rule.update', entityType: null, entityId: id, before, after }, db);
      return toAssignmentRuleDto(after);
    });
  }

  async remove(user: RequestUser, id: string): Promise<void> {
    await this.tx.run(async (db) => {
      const before = await this.rules.findOneOrFail(user.organizationId, id, db);
      await this.rules.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'assignment_rule.delete', entityType: null, entityId: id, before }, db);
    });
  }

  private async assertTargets(
    orgId: string,
    dto: UpdateAssignmentRuleDto,
    strategy: string,
    db: Db,
    existingUserId: string | null = null,
  ): Promise<void> {
    if (dto.targetTeamId && !(await this.rules.teamExists(orgId, dto.targetTeamId, db))) {
      throw new BadRequestException({ message: 'targetTeamId not found', details: { field: 'targetTeamId' } });
    }
    if (dto.targetUserId && !(await this.users.isAssignableStaff(orgId, dto.targetUserId, db))) {
      throw new BadRequestException({ message: 'targetUserId must be an active staff user', details: { field: 'targetUserId' } });
    }
    const userId = dto.targetUserId === undefined ? existingUserId : dto.targetUserId;
    if (strategy === 'rule' && !userId && !dto.targetTeamId) {
      throw new BadRequestException({ message: 'strategy=rule needs targetUserId or targetTeamId', details: { field: 'targetUserId' } });
    }
  }
}
