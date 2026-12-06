import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------

export const MESSAGE_INCLUDE = { sentBy: { select: USER_REF_SELECT } } as const satisfies Prisma.MessageInclude;
export type MessageRow = Prisma.MessageGetPayload<{ include: typeof MESSAGE_INCLUDE }>;
export const MESSAGE_SORTABLE = ['createdAt', 'sentAt', 'status'] as const satisfies readonly (keyof Prisma.MessageOrderByWithRelationInput)[];

@Injectable()
export class MessagesRepository extends BaseRepository<
  MessageRow,
  Prisma.MessageWhereInput,
  Prisma.MessageUncheckedCreateInput,
  Prisma.MessageUncheckedUpdateInput,
  Prisma.MessageOrderByWithRelationInput
> {
  protected readonly entityName = 'Message';
  protected override readonly include = MESSAGE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.message;
  }

  findByProviderId(orgId: string, providerMessageId: string, db?: Db): Promise<MessageRow | null> {
    return this.findFirst(orgId, { providerMessageId }, db);
  }

  /**
   * Looks up a message by id with NO organization scope. Only for the public tracking
   * endpoints (pixel/click), which learn the id from the URL and must resolve its tenant
   * themselves before recording anything; every write after this still passes that tenant.
   */
  unscopedFindById(id: string, db?: Db): Promise<MessageRow | null> {
    return (db ?? this.prisma).message.findFirst({ where: { id, deletedAt: null }, include: this.include }) as Promise<MessageRow | null>;
  }
}

// ---------------------------------------------------------------------------
// Conversations (list view embeds the most recent 100 messages)
// ---------------------------------------------------------------------------

export const CONVERSATION_INCLUDE = {
  client: { select: { id: true, name: true } },
  lead: { select: { id: true, name: true } },
  contact: { select: { id: true, firstName: true, lastName: true } },
  assignee: { select: USER_REF_SELECT },
  messages: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { sentBy: { select: USER_REF_SELECT } },
  },
} as const satisfies Prisma.ConversationInclude;
export type ConversationRow = Prisma.ConversationGetPayload<{ include: typeof CONVERSATION_INCLUDE }>;

export const CONVERSATION_SORTABLE = ['lastMessageAt', 'createdAt', 'updatedAt', 'unreadCount', 'status'] as const satisfies readonly (keyof Prisma.ConversationOrderByWithRelationInput)[];
export const CONVERSATION_SEARCH_FIELDS = ['subject', 'participantAddress'] as const satisfies readonly (keyof Prisma.ConversationWhereInput)[];

@Injectable()
export class ConversationsRepository extends BaseRepository<
  ConversationRow,
  Prisma.ConversationWhereInput,
  Prisma.ConversationUncheckedCreateInput,
  Prisma.ConversationUncheckedUpdateInput,
  Prisma.ConversationOrderByWithRelationInput
> {
  protected readonly entityName = 'Conversation';
  protected override readonly include = CONVERSATION_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.conversation;
  }
}

// ---------------------------------------------------------------------------
// Call logs
// ---------------------------------------------------------------------------

export const CALL_LOG_INCLUDE = {
  user: { select: USER_REF_SELECT },
} as const satisfies Prisma.CallLogInclude;
export type CallLogRow = Prisma.CallLogGetPayload<{ include: typeof CALL_LOG_INCLUDE }>;
export const CALL_LOG_SORTABLE = ['startedAt', 'createdAt', 'durationSeconds', 'outcome'] as const satisfies readonly (keyof Prisma.CallLogOrderByWithRelationInput)[];
export const CALL_LOG_SEARCH_FIELDS = ['phoneNumber', 'notes'] as const satisfies readonly (keyof Prisma.CallLogWhereInput)[];

@Injectable()
export class CallLogsRepository extends BaseRepository<
  CallLogRow,
  Prisma.CallLogWhereInput,
  Prisma.CallLogUncheckedCreateInput,
  Prisma.CallLogUncheckedUpdateInput,
  Prisma.CallLogOrderByWithRelationInput
> {
  protected readonly entityName = 'Call log';
  protected override readonly include = CALL_LOG_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.callLog;
  }
}

// ---------------------------------------------------------------------------
// Canned responses
// ---------------------------------------------------------------------------

export type CannedResponseRow = Prisma.CannedResponseGetPayload<object>;
export const CANNED_RESPONSE_SORTABLE = ['title', 'shortcut', 'createdAt'] as const satisfies readonly (keyof Prisma.CannedResponseOrderByWithRelationInput)[];
export const CANNED_RESPONSE_SEARCH_FIELDS = ['title', 'shortcut', 'body'] as const satisfies readonly (keyof Prisma.CannedResponseWhereInput)[];

@Injectable()
export class CannedResponsesRepository extends BaseRepository<
  CannedResponseRow,
  Prisma.CannedResponseWhereInput,
  Prisma.CannedResponseUncheckedCreateInput,
  Prisma.CannedResponseUncheckedUpdateInput,
  Prisma.CannedResponseOrderByWithRelationInput
> {
  protected readonly entityName = 'Canned response';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.cannedResponse;
  }
}
