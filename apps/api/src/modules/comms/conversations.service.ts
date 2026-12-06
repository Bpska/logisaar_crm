import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { ActivityLogService } from '../../common/activity/activity-log.service';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';
import { UsersRepository } from '../users/users.repository';
import { CONVERSATION_SEARCH_FIELDS, CONVERSATION_SORTABLE, ConversationsRepository } from './comms.repository';
import { toConversationDto, toMessageDto } from './comms.mapper';
import type { ConversationResponseDto, MessageResponseDto } from './dto/conversation.dto';
import type { AddConversationNoteDto, AssignConversationDto, CreateConversationDto, ListConversationsQueryDto, UpdateConversationDto } from './dto/conversation.dto';
import { CommsThreadsService } from './threads.service';

export function buildConversationFilters(query: ListConversationsQueryDto): Prisma.ConversationWhereInput {
  const search = buildSearchWhere(query.q, CONVERSATION_SEARCH_FIELDS);
  const and: Prisma.ConversationWhereInput[] = [];
  if (search) and.push(search);
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.leadId) and.push({ leadId: query.leadId });
  if (query.contactId) and.push({ contactId: query.contactId });
  if (query.assigneeId) and.push({ assigneeId: query.assigneeId });
  if (query.channel) and.push({ channel: { in: query.channel } });
  if (query.status) and.push({ status: { in: query.status } });
  if (query.unread) and.push({ unreadCount: { gt: 0 } });
  if (query.unassigned) and.push({ assigneeId: null });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class ConversationsService {
  constructor(
    private readonly conversations: ConversationsRepository,
    private readonly threads: CommsThreadsService,
    private readonly clients: ClientsRepository,
    private readonly leads: LeadsRepository,
    private readonly contacts: ContactsRepository,
    private readonly users: UsersRepository,
    private readonly audit: AuditService,
    private readonly activity: ActivityLogService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListConversationsQueryDto): Promise<PaginatedResponse<ConversationResponseDto>> {
    const { rows, total } = await this.conversations.findPage(user.organizationId, {
      where: buildConversationFilters(query),
      ...buildListArgs(query, { sortable: CONVERSATION_SORTABLE, defaultSort: '-lastMessageAt' }),
    });
    return paginate(rows.map(toConversationDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ConversationResponseDto> {
    return toConversationDto(await this.conversations.findOneOrFail(user.organizationId, id));
  }

  /** `channel: note` appends an internal note; other channels just open an (empty) thread. */
  create(user: RequestUser, dto: CreateConversationDto): Promise<ConversationResponseDto> {
    const orgId = user.organizationId;
    if (dto.body && dto.channel !== 'note') {
      throw new BadRequestException({ message: 'Only notes can be posted here; use /comms/email/send or /comms/whatsapp/send', details: { field: 'body' } });
    }
    if (dto.channel === 'note' && !dto.body) throw new BadRequestException({ message: 'body is required for notes', details: { field: 'body' } });
    if (!dto.clientId && !dto.leadId && !dto.contactId) {
      throw new BadRequestException({ message: 'One of clientId, leadId or contactId is required', details: { field: 'clientId' } });
    }
    return this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const { row, created } = await this.threads.resolveThread(
        orgId,
        { channel: dto.channel, participantAddress: dto.participantAddress, clientId: dto.clientId, leadId: dto.leadId, contactId: dto.contactId, subject: dto.subject, assigneeId: dto.assigneeId },
        db,
      );
      if (created) {
        await this.audit.record({ actor: user, action: 'create', entityType: 'conversation', entityId: row.id, after: row }, db);
      }
      if (dto.channel === 'note' && dto.body) {
        const now = new Date();
        const message = await this.threads.appendMessage(
          orgId,
          row.id,
          { channel: 'note', direction: 'outbound', status: 'sent', body: dto.body, sentById: user.id, sentAt: now },
          db,
        );
        await this.audit.record({ actor: user, action: 'create', entityType: 'message', entityId: message.id, after: message }, db);
        const target = dto.clientId ? ({ type: 'client', id: dto.clientId } as const) : dto.leadId ? ({ type: 'lead', id: dto.leadId } as const) : null;
        if (target) {
          await this.activity.log(
            { actor: user, organizationId: orgId, entityType: target.type, entityId: target.id, action: 'note.added', description: `${user.name} added a note`, metadata: { messageId: message.id } },
            db,
          );
        }
      }
      return toConversationDto(await this.conversations.findOneOrFail(orgId, row.id, db));
    });
  }

  update(user: RequestUser, id: string, dto: UpdateConversationDto): Promise<ConversationResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.conversations.findOneOrFail(user.organizationId, id, db);
      if (dto.assigneeId && !(await this.users.isAssignableStaff(user.organizationId, dto.assigneeId, db))) {
        throw new BadRequestException({ message: 'assigneeId must be an active staff user', details: { field: 'assigneeId' } });
      }
      const after = await this.conversations.update(user.organizationId, id, dto, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'conversation', entityId: id, before, after }, db);
      return toConversationDto(after);
    });
  }

  async markRead(user: RequestUser, id: string): Promise<ConversationResponseDto> {
    await this.conversations.findOneOrFail(user.organizationId, id);
    return toConversationDto(await this.conversations.update(user.organizationId, id, { unreadCount: 0 }));
  }

  /** Convenience wrapper over `PATCH :id` for the inbox's "assign to" dropdown. Omitting `userId` unassigns. */
  assign(user: RequestUser, id: string, dto: AssignConversationDto): Promise<ConversationResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.conversations.findOneOrFail(user.organizationId, id, db);
      if (dto.userId && !(await this.users.isAssignableStaff(user.organizationId, dto.userId, db))) {
        throw new BadRequestException({ message: 'userId must be an active staff user', details: { field: 'userId' } });
      }
      const after = await this.conversations.update(user.organizationId, id, { assigneeId: dto.userId ?? null }, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'conversation', entityId: id, before, after }, db);
      return toConversationDto(after);
    });
  }

  /** Convenience wrapper that posts an internal note on an already-open conversation. */
  addNote(user: RequestUser, id: string, dto: AddConversationNoteDto): Promise<MessageResponseDto> {
    return this.tx.run(async (db) => {
      const conversation = await this.conversations.findOneOrFail(user.organizationId, id, db);
      const message = await this.threads.appendMessage(
        user.organizationId,
        conversation.id,
        { channel: 'note', direction: 'outbound', status: 'sent', body: dto.body, sentById: user.id, sentAt: new Date() },
        db,
      );
      await this.audit.record({ actor: user, action: 'create', entityType: 'message', entityId: message.id, after: message }, db);
      return toMessageDto(message);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.conversations.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'conversation', entityId: id, before }, db);
    });
  }

  private async assertRefs(orgId: string, dto: CreateConversationDto, db: Db): Promise<void> {
    const checks: [string | undefined, () => Promise<boolean>, string][] = [
      [dto.clientId, () => this.clients.exists(orgId, dto.clientId as string, db), 'clientId'],
      [dto.leadId, () => this.leads.exists(orgId, dto.leadId as string, db), 'leadId'],
      [dto.contactId, () => this.contacts.exists(orgId, dto.contactId as string, db), 'contactId'],
      [dto.assigneeId, () => this.users.isAssignableStaff(orgId, dto.assigneeId as string, db), 'assigneeId'],
    ];
    for (const [value, check, field] of checks) {
      if (value && !(await check())) throw new BadRequestException({ message: `${field} not found`, details: { field } });
    }
  }
}
