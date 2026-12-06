import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export const ONBOARDING_TEMPLATE_INCLUDE = {
  items: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
} as const satisfies Prisma.OnboardingTemplateInclude;

export type OnboardingTemplateRow = Prisma.OnboardingTemplateGetPayload<{ include: typeof ONBOARDING_TEMPLATE_INCLUDE }>;

export const ONBOARDING_TEMPLATE_SORTABLE = ['createdAt', 'updatedAt', 'name', 'isDefault'] as const satisfies readonly (keyof Prisma.OnboardingTemplateOrderByWithRelationInput)[];
export const ONBOARDING_TEMPLATE_SEARCH_FIELDS = ['name', 'description'] as const satisfies readonly (keyof Prisma.OnboardingTemplateWhereInput)[];

@Injectable()
export class OnboardingTemplatesRepository extends BaseRepository<
  OnboardingTemplateRow,
  Prisma.OnboardingTemplateWhereInput,
  Prisma.OnboardingTemplateUncheckedCreateInput,
  Prisma.OnboardingTemplateUncheckedUpdateInput,
  Prisma.OnboardingTemplateOrderByWithRelationInput
> {
  protected readonly entityName = 'Onboarding template';
  protected override readonly include = ONBOARDING_TEMPLATE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.onboardingTemplate;
  }

  findDefault(orgId: string, db?: Db): Promise<OnboardingTemplateRow | null> {
    return this.findFirst(orgId, { isDefault: true }, db);
  }

  /** Clears the default flag everywhere except `exceptId`. */
  async clearDefault(orgId: string, exceptId: string | null, db: Db): Promise<void> {
    await db.onboardingTemplate.updateMany({
      where: { organizationId: orgId, deletedAt: null, isDefault: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isDefault: false },
    });
  }

  /** Template names are unique per org including soft-deleted rows. */
  async nameTaken(orgId: string, name: string, exceptId: string | null, db: Db): Promise<boolean> {
    return (
      (await db.onboardingTemplate.count({ where: { organizationId: orgId, name, ...(exceptId ? { id: { not: exceptId } } : {}) } })) > 0
    );
  }
}

@Injectable()
export class OnboardingTemplateItemsRepository extends BaseRepository<
  Prisma.OnboardingTemplateItemGetPayload<object>,
  Prisma.OnboardingTemplateItemWhereInput,
  Prisma.OnboardingTemplateItemUncheckedCreateInput,
  Prisma.OnboardingTemplateItemUncheckedUpdateInput,
  Prisma.OnboardingTemplateItemOrderByWithRelationInput
> {
  protected readonly entityName = 'Onboarding template item';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.onboardingTemplateItem;
  }

  async softDeleteAll(orgId: string, templateId: string, db: Db): Promise<void> {
    await db.onboardingTemplateItem.updateMany({
      where: { organizationId: orgId, templateId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
  }

  async createMany(orgId: string, rows: Omit<Prisma.OnboardingTemplateItemUncheckedCreateInput, 'organizationId'>[], db: Db): Promise<void> {
    if (rows.length === 0) return;
    await db.onboardingTemplateItem.createMany({ data: rows.map((r) => ({ ...r, organizationId: orgId })) });
  }
}

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------

export const ONBOARDING_CHECKLIST_INCLUDE = {
  items: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
} as const satisfies Prisma.OnboardingChecklistInclude;

export type OnboardingChecklistRow = Prisma.OnboardingChecklistGetPayload<{ include: typeof ONBOARDING_CHECKLIST_INCLUDE }>;
export type OnboardingItemRow = OnboardingChecklistRow['items'][number];

@Injectable()
export class OnboardingChecklistsRepository extends BaseRepository<
  OnboardingChecklistRow,
  Prisma.OnboardingChecklistWhereInput,
  Prisma.OnboardingChecklistUncheckedCreateInput,
  Prisma.OnboardingChecklistUncheckedUpdateInput,
  Prisma.OnboardingChecklistOrderByWithRelationInput
> {
  protected readonly entityName = 'Onboarding checklist';
  protected override readonly include = ONBOARDING_CHECKLIST_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.onboardingChecklist;
  }

  /** The client's most recently created checklist. */
  async findLatestForClient(orgId: string, clientId: string, db?: Db): Promise<OnboardingChecklistRow | null> {
    const [row] = await this.findMany(orgId, { where: { clientId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 }, db);
    return row ?? null;
  }
}

@Injectable()
export class OnboardingItemsRepository extends BaseRepository<
  OnboardingItemRow,
  Prisma.OnboardingItemWhereInput,
  Prisma.OnboardingItemUncheckedCreateInput,
  Prisma.OnboardingItemUncheckedUpdateInput,
  Prisma.OnboardingItemOrderByWithRelationInput
> {
  protected readonly entityName = 'Onboarding item';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.onboardingItem;
  }

  async createMany(orgId: string, rows: Omit<Prisma.OnboardingItemUncheckedCreateInput, 'organizationId'>[], db: Db): Promise<void> {
    if (rows.length === 0) return;
    await db.onboardingItem.createMany({ data: rows.map((r) => ({ ...r, organizationId: orgId })) });
  }

  async statuses(orgId: string, checklistId: string, db: Db): Promise<OnboardingItemRow['status'][]> {
    const rows = await db.onboardingItem.findMany({
      where: { organizationId: orgId, checklistId, deletedAt: null },
      select: { status: true },
    });
    return rows.map((r) => r.status);
  }
}

// ---------------------------------------------------------------------------
// Public links (no-login client submission)
// ---------------------------------------------------------------------------

export type OnboardingPublicLinkRow = Prisma.OnboardingPublicLinkGetPayload<object>;

@Injectable()
export class OnboardingPublicLinksRepository extends BaseRepository<
  OnboardingPublicLinkRow,
  Prisma.OnboardingPublicLinkWhereInput,
  Prisma.OnboardingPublicLinkUncheckedCreateInput,
  Prisma.OnboardingPublicLinkUncheckedUpdateInput,
  Prisma.OnboardingPublicLinkOrderByWithRelationInput
> {
  protected readonly entityName = 'Onboarding public link';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.onboardingPublicLink;
  }

  /** Looked up by the raw token, org-agnostic (the token itself is the secret). Not scoped to an org. */
  findByToken(token: string, db: Db = this.prisma): Promise<OnboardingPublicLinkRow | null> {
    return db.onboardingPublicLink.findUnique({ where: { token } });
  }

  /**
   * Active links whose checklist still has a pending, client-input item due within
   * `withinMs`, not reminded in the last `throttleMs`. Cross-tenant (background job).
   */
  async findDueForReminder(withinMs: number, throttleMs: number, db: Db = this.prisma) {
    const now = new Date();
    return db.onboardingPublicLink.findMany({
      where: {
        deletedAt: null,
        expiresAt: { gt: now },
        OR: [{ lastRemindedAt: null }, { lastRemindedAt: { lt: new Date(now.getTime() - throttleMs) } }],
        checklist: {
          deletedAt: null,
          items: { some: { deletedAt: null, requiresClientInput: true, status: { notIn: ['completed', 'skipped'] }, dueDate: { lte: new Date(now.getTime() + withinMs) } } },
        },
      },
      include: {
        client: { select: { id: true, name: true, email: true } },
        checklist: {
          include: {
            items: {
              where: { deletedAt: null, requiresClientInput: true, status: { notIn: ['completed', 'skipped'] }, dueDate: { lte: new Date(now.getTime() + withinMs) } },
              select: { title: true, dueDate: true },
            },
          },
        },
      },
    });
  }
}
