import { Injectable } from '@nestjs/common';
import type { EntityType, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const TAG_INCLUDE = {
  _count: { select: { taggables: { where: { deletedAt: null } } } },
} as const satisfies Prisma.TagInclude;
export type TagRow = Prisma.TagGetPayload<{ include: typeof TAG_INCLUDE }>;
export const TAG_SORTABLE = ['createdAt', 'name'] as const satisfies readonly (keyof Prisma.TagOrderByWithRelationInput)[];
export const TAG_SEARCH_FIELDS = ['name'] as const satisfies readonly (keyof Prisma.TagWhereInput)[];

@Injectable()
export class TagsRepository extends BaseRepository<
  TagRow,
  Prisma.TagWhereInput,
  Prisma.TagUncheckedCreateInput,
  Prisma.TagUncheckedUpdateInput,
  Prisma.TagOrderByWithRelationInput
> {
  protected readonly entityName = 'Tag';
  protected override readonly include = TAG_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.tag;
  }

  /** The (organization, name) unique index spans soft-deleted rows, so a deleted tag is revived. */
  findDeletedByName(orgId: string, name: string, db: Db = this.prisma) {
    return db.tag.findFirst({ where: { organizationId: orgId, name, deletedAt: { not: null } } });
  }

  async restore(orgId: string, id: string, data: Prisma.TagUncheckedUpdateInput, db: Db = this.prisma): Promise<TagRow> {
    return db.tag.update({ where: { id, organizationId: orgId }, data: { ...data, deletedAt: null }, include: TAG_INCLUDE });
  }

  /** Case-insensitive duplicate check among live tags. */
  async nameTaken(orgId: string, name: string, exceptId?: string, db?: Db): Promise<boolean> {
    return (await this.count(orgId, { name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) }, db)) > 0;
  }

  /** Tags attached to one record. */
  async findByEntity(orgId: string, entityType: EntityType, entityId: string, db: Db = this.prisma): Promise<TagRow[]> {
    return db.tag.findMany({
      where: { organizationId: orgId, deletedAt: null, taggables: { some: { organizationId: orgId, entityType, entityId, deletedAt: null } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: TAG_INCLUDE,
    });
  }
}

@Injectable()
export class TaggablesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Includes soft-deleted rows: the (tag, entityType, entityId) unique index spans them. */
  findAny(orgId: string, tagId: string, entityType: EntityType, entityId: string, db: Db = this.prisma) {
    return db.taggable.findFirst({ where: { organizationId: orgId, tagId, entityType, entityId } });
  }

  async attach(orgId: string, tagId: string, entityType: EntityType, entityId: string, db: Db = this.prisma): Promise<boolean> {
    const existing = await this.findAny(orgId, tagId, entityType, entityId, db);
    if (existing && !existing.deletedAt) return false;
    if (existing) {
      await db.taggable.update({ where: { id: existing.id }, data: { deletedAt: null } });
    } else {
      await db.taggable.create({ data: { organizationId: orgId, tagId, entityType, entityId } });
    }
    return true;
  }

  async detach(orgId: string, tagId: string, entityType: EntityType, entityId: string, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.taggable.updateMany({
      where: { organizationId: orgId, tagId, entityType, entityId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return count > 0;
  }

  /** Ids of records of `entityType` carrying ANY of the tags (used for campaign audiences). */
  async entityIdsForTags(orgId: string, tagIds: string[], entityType: EntityType, db: Db = this.prisma): Promise<string[]> {
    const rows = await db.taggable.findMany({
      where: { organizationId: orgId, entityType, tagId: { in: tagIds }, deletedAt: null, tag: { deletedAt: null } },
      select: { entityId: true },
      distinct: ['entityId'],
    });
    return rows.map((r) => r.entityId);
  }

  async detachAll(orgId: string, tagId: string, db: Db = this.prisma): Promise<void> {
    await db.taggable.updateMany({ where: { organizationId: orgId, tagId, deletedAt: null }, data: { deletedAt: new Date() } });
  }
}
