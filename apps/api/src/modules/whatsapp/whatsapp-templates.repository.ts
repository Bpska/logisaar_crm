import { Injectable } from '@nestjs/common';
import type { Prisma, WhatsappTemplate } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type WhatsappTemplateRow = WhatsappTemplate;
export const WHATSAPP_TEMPLATE_SORTABLE = ['createdAt', 'updatedAt', 'name', 'approvalStatus', 'category', 'language'] as const satisfies readonly (keyof Prisma.WhatsappTemplateOrderByWithRelationInput)[];
export const WHATSAPP_TEMPLATE_SEARCH_FIELDS = ['name', 'bodyText'] as const satisfies readonly (keyof Prisma.WhatsappTemplateWhereInput)[];

@Injectable()
export class WhatsappTemplatesRepository extends BaseRepository<
  WhatsappTemplateRow,
  Prisma.WhatsappTemplateWhereInput,
  Prisma.WhatsappTemplateUncheckedCreateInput,
  Prisma.WhatsappTemplateUncheckedUpdateInput,
  Prisma.WhatsappTemplateOrderByWithRelationInput
> {
  protected readonly entityName = 'WhatsApp template';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.whatsappTemplate;
  }

  /**
   * Upsert keyed by (organization, name, language), including soft-deleted rows (the unique
   * index spans them), which are restored. Used by the Meta template sync.
   */
  async upsertFromProvider(
    orgId: string,
    key: { name: string; language: string },
    data: Omit<Prisma.WhatsappTemplateUncheckedUpdateInput, 'organizationId' | 'name' | 'language'>,
    create: Omit<Prisma.WhatsappTemplateUncheckedCreateInput, 'organizationId' | 'name' | 'language'>,
    db: Db = this.prisma,
  ): Promise<{ row: WhatsappTemplateRow; created: boolean }> {
    const existing = await db.whatsappTemplate.findFirst({ where: { organizationId: orgId, ...key } });
    if (existing) {
      const row = await db.whatsappTemplate.update({ where: { id: existing.id }, data: { ...data, deletedAt: null } });
      return { row, created: false };
    }
    const row = await db.whatsappTemplate.create({ data: { ...create, ...key, organizationId: orgId } });
    return { row, created: true };
  }
}
