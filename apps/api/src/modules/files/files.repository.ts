import { Injectable } from '@nestjs/common';
import type { EntityType, Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const FILE_INCLUDE = {
  uploadedBy: { select: USER_REF_SELECT },
} as const satisfies Prisma.FileInclude;

export type FileRow = Prisma.FileGetPayload<{ include: typeof FILE_INCLUDE }>;

export const FILE_SORTABLE = ['createdAt', 'originalName', 'sizeBytes', 'mimeType'] as const satisfies readonly (keyof Prisma.FileOrderByWithRelationInput)[];
export const FILE_SEARCH_FIELDS = ['originalName', 'folder'] as const satisfies readonly (keyof Prisma.FileWhereInput)[];

interface Counter {
  count(args: { where: object }): Promise<number>;
}

/** Every EntityType value -> the Prisma delegate holding that entity (all are org-scoped + soft-deleted). */
const ENTITY_DELEGATES: Record<Exclude<EntityType, 'organization'>, (db: Db) => Counter> = {
  user: (db) => db.user,
  lead: (db) => db.lead,
  contact: (db) => db.contact,
  company: (db) => db.company,
  client: (db) => db.client,
  deal: (db) => db.deal,
  proposal: (db) => db.proposal,
  project: (db) => db.project,
  milestone: (db) => db.milestone,
  task: (db) => db.task,
  onboarding_checklist: (db) => db.onboardingChecklist,
  onboarding_item: (db) => db.onboardingItem,
  conversation: (db) => db.conversation,
  message: (db) => db.message,
  campaign: (db) => db.campaign,
  invoice: (db) => db.invoice,
  payment: (db) => db.payment,
  credit_note: (db) => db.creditNote,
  weekly_update_draft: (db) => db.weeklyUpdateDraft,
  automation: (db) => db.automation,
  integration: (db) => db.integration,
  canned_response: (db) => db.cannedResponse,
  email_sequence: (db) => db.emailSequence,
};

@Injectable()
export class FilesRepository extends BaseRepository<
  FileRow,
  Prisma.FileWhereInput,
  Prisma.FileUncheckedCreateInput,
  Prisma.FileUncheckedUpdateInput,
  Prisma.FileOrderByWithRelationInput
> {
  protected readonly entityName = 'File';
  protected override readonly include = FILE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.file;
  }

  /** True when the (type, id) entity exists live in the organization. */
  async entityExists(orgId: string, entityType: EntityType, entityId: string, db: Db = this.prisma): Promise<boolean> {
    if (entityType === 'organization') return entityId === orgId;
    const counter = ENTITY_DELEGATES[entityType](db);
    return (await counter.count({ where: { id: entityId, organizationId: orgId, deletedAt: null } })) > 0;
  }
}
