import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate, range } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';
import { UsersRepository } from '../users/users.repository';
import { CALL_LOG_SEARCH_FIELDS, CALL_LOG_SORTABLE, CallLogsRepository, ConversationsRepository } from './comms.repository';
import { toCallLogDto } from './comms.mapper';
import type { CallLogResponseDto, CreateCallLogDto, ListCallLogsQueryDto, UpdateCallLogDto } from './dto/call-log.dto';

export function buildCallLogFilters(query: ListCallLogsQueryDto): Prisma.CallLogWhereInput {
  const and: Prisma.CallLogWhereInput[] = [];
  const search = buildSearchWhere(query.q, CALL_LOG_SEARCH_FIELDS);
  if (search) and.push(search);
  for (const key of ['clientId', 'leadId', 'contactId', 'userId', 'direction'] as const) {
    if (query[key]) and.push({ [key]: query[key] });
  }
  if (query.outcome) and.push({ outcome: { in: query.outcome } });
  const started = range(query.from, query.to);
  if (started) and.push({ startedAt: started });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class CallLogsService {
  constructor(
    private readonly callLogs: CallLogsRepository,
    private readonly conversations: ConversationsRepository,
    private readonly clients: ClientsRepository,
    private readonly leads: LeadsRepository,
    private readonly contacts: ContactsRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly activity: ActivityLogService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListCallLogsQueryDto): Promise<PaginatedResponse<CallLogResponseDto>> {
    const { rows, total } = await this.callLogs.findPage(user.organizationId, {
      where: buildCallLogFilters(query),
      ...buildListArgs(query, { sortable: CALL_LOG_SORTABLE, defaultSort: '-startedAt' }),
    });
    return paginate(rows.map(toCallLogDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<CallLogResponseDto> {
    return toCallLogDto(await this.callLogs.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateCallLogDto): Promise<CallLogResponseDto> {
    return this.tx.run(async (db) => {
      await this.assertRefs(user.organizationId, dto, db);
      const row = await this.callLogs.create(
        user.organizationId,
        { ...dto, userId: dto.userId ?? user.id, startedAt: dto.startedAt ?? new Date(), durationSeconds: dto.durationSeconds ?? 0 },
        db,
      );
      await this.audit.record({ actor: user, action: 'call_log.create', entityType: null, entityId: row.id, after: row }, db);
      const target = row.clientId ? ({ type: 'client', id: row.clientId } as const) : row.leadId ? ({ type: 'lead', id: row.leadId } as const) : null;
      if (target) {
        await this.activity.log(
          { actor: user, organizationId: user.organizationId, entityType: target.type, entityId: target.id, action: 'call.logged', description: `${row.direction} call ${row.outcome ?? ''}`.trim(), metadata: { callLogId: row.id, durationSeconds: row.durationSeconds } },
          db,
        );
      }
      return toCallLogDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateCallLogDto): Promise<CallLogResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.callLogs.findOneOrFail(user.organizationId, id, db);
      await this.assertRefs(user.organizationId, dto, db);
      const after = await this.callLogs.update(user.organizationId, id, dto, db);
      await this.audit.record({ actor: user, action: 'call_log.update', entityType: null, entityId: id, before, after }, db);
      return toCallLogDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.callLogs.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'call_log.delete', entityType: null, entityId: id, before }, db);
    });
  }

  private async assertRefs(orgId: string, dto: Partial<CreateCallLogDto>, db: Db): Promise<void> {
    const checks: [string | undefined, () => Promise<boolean>, string][] = [
      [dto.clientId, () => this.clients.exists(orgId, dto.clientId as string, db), 'clientId'],
      [dto.leadId, () => this.leads.exists(orgId, dto.leadId as string, db), 'leadId'],
      [dto.contactId, () => this.contacts.exists(orgId, dto.contactId as string, db), 'contactId'],
      [dto.conversationId, () => this.conversations.exists(orgId, dto.conversationId as string, db), 'conversationId'],
      [dto.userId, () => this.users.isAssignableStaff(orgId, dto.userId as string, db), 'userId'],
    ];
    for (const [value, check, field] of checks) {
      if (value && !(await check())) throw new BadRequestException({ message: `${field} not found`, details: { field } });
    }
  }
}
