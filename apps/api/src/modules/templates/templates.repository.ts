import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const PROJECT_TEMPLATE_INCLUDE = {
  service: { select: { id: true, name: true } },
  templateTasks: { where: { deletedAt: null }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] },
} as const satisfies Prisma.ProjectTemplateInclude;

export type ProjectTemplateRow = Prisma.ProjectTemplateGetPayload<{ include: typeof PROJECT_TEMPLATE_INCLUDE }>;
export type TemplateTaskRow = ProjectTemplateRow['templateTasks'][number];

export const PROJECT_TEMPLATE_SORTABLE = ['createdAt', 'updatedAt', 'name', 'durationDays', 'isActive'] as const satisfies readonly (keyof Prisma.ProjectTemplateOrderByWithRelationInput)[];
export const PROJECT_TEMPLATE_SEARCH_FIELDS = ['name', 'description'] as const satisfies readonly (keyof Prisma.ProjectTemplateWhereInput)[];

@Injectable()
export class ProjectTemplatesRepository extends BaseRepository<
  ProjectTemplateRow,
  Prisma.ProjectTemplateWhereInput,
  Prisma.ProjectTemplateUncheckedCreateInput,
  Prisma.ProjectTemplateUncheckedUpdateInput,
  Prisma.ProjectTemplateOrderByWithRelationInput
> {
  protected readonly entityName = 'Project template';
  protected override readonly include = PROJECT_TEMPLATE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.projectTemplate;
  }
}

@Injectable()
export class TemplateTasksRepository extends BaseRepository<
  TemplateTaskRow,
  Prisma.TemplateTaskWhereInput,
  Prisma.TemplateTaskUncheckedCreateInput,
  Prisma.TemplateTaskUncheckedUpdateInput,
  Prisma.TemplateTaskOrderByWithRelationInput
> {
  protected readonly entityName = 'Template task';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.templateTask;
  }

  async softDeleteAll(orgId: string, templateId: string, db: Db): Promise<void> {
    await db.templateTask.updateMany({
      where: { organizationId: orgId, templateId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
  }
}
