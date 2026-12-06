import { Injectable } from '@nestjs/common';
import type { EmailTemplate, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export type EmailTemplateRow = EmailTemplate;
export const EMAIL_TEMPLATE_SORTABLE = ['createdAt', 'updatedAt', 'name', 'category'] as const satisfies readonly (keyof Prisma.EmailTemplateOrderByWithRelationInput)[];
export const EMAIL_TEMPLATE_SEARCH_FIELDS = ['name', 'subject', 'category'] as const satisfies readonly (keyof Prisma.EmailTemplateWhereInput)[];

@Injectable()
export class EmailTemplatesRepository extends BaseRepository<
  EmailTemplateRow,
  Prisma.EmailTemplateWhereInput,
  Prisma.EmailTemplateUncheckedCreateInput,
  Prisma.EmailTemplateUncheckedUpdateInput,
  Prisma.EmailTemplateOrderByWithRelationInput
> {
  protected readonly entityName = 'Email template';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.emailTemplate;
  }
}
