import { Injectable } from '@nestjs/common';
import type { CustomField, CustomFieldValue, EntityType, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type CustomFieldRow = CustomField;
export const CUSTOM_FIELD_SORTABLE = ['position', 'createdAt', 'label', 'key', 'entityType'] as const satisfies readonly (keyof Prisma.CustomFieldOrderByWithRelationInput)[];
export const CUSTOM_FIELD_SEARCH_FIELDS = ['key', 'label'] as const satisfies readonly (keyof Prisma.CustomFieldWhereInput)[];

@Injectable()
export class CustomFieldsRepository extends BaseRepository<
  CustomFieldRow,
  Prisma.CustomFieldWhereInput,
  Prisma.CustomFieldUncheckedCreateInput,
  Prisma.CustomFieldUncheckedUpdateInput,
  Prisma.CustomFieldOrderByWithRelationInput
> {
  protected readonly entityName = 'Custom field';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.customField;
  }

  /** (organization, entityType, key) is unique across soft-deleted rows. */
  findAnyByKey(orgId: string, entityType: EntityType, key: string, db: Db = this.prisma) {
    return db.customField.findFirst({ where: { organizationId: orgId, entityType, key } });
  }

  restore(orgId: string, id: string, data: Prisma.CustomFieldUncheckedUpdateInput, db: Db = this.prisma) {
    return db.customField.update({ where: { id, organizationId: orgId }, data: { ...data, deletedAt: null } });
  }
}

@Injectable()
export class CustomFieldValuesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findForEntity(orgId: string, entityType: EntityType, entityId: string, db: Db = this.prisma): Promise<CustomFieldValue[]> {
    return db.customFieldValue.findMany({ where: { organizationId: orgId, entityType, entityId, deletedAt: null } });
  }

  /** Upsert keyed by (field, entity); revives a previously cleared value. */
  upsert(orgId: string, customFieldId: string, entityType: EntityType, entityId: string, value: Prisma.InputJsonValue, db: Db = this.prisma) {
    return db.customFieldValue.upsert({
      where: { customFieldId_entityId: { customFieldId, entityId } },
      create: { organizationId: orgId, customFieldId, entityType, entityId, value },
      update: { value, deletedAt: null },
    });
  }

  async clear(orgId: string, customFieldId: string, entityId: string, db: Db = this.prisma): Promise<boolean> {
    const { count } = await db.customFieldValue.updateMany({
      where: { organizationId: orgId, customFieldId, entityId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return count > 0;
  }

  async clearForField(orgId: string, customFieldId: string, db: Db = this.prisma): Promise<void> {
    await db.customFieldValue.updateMany({ where: { organizationId: orgId, customFieldId, deletedAt: null }, data: { deletedAt: new Date() } });
  }
}
