import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ServicesRepository } from '../services/services.repository';
import { normalizeChecklist } from '../tasks/checklist';
import type {
  CreateProjectTemplateDto,
  ListProjectTemplatesQueryDto,
  ProjectTemplateResponseDto,
  TemplateTaskInputDto,
  UpdateProjectTemplateDto,
} from './dto/project-template.dto';
import { toProjectTemplateDto } from './templates.mapper';
import { PROJECT_TEMPLATE_SEARCH_FIELDS, PROJECT_TEMPLATE_SORTABLE, ProjectTemplatesRepository, TemplateTasksRepository } from './templates.repository';

export function buildProjectTemplateFilters(query: ListProjectTemplatesQueryDto): Prisma.ProjectTemplateWhereInput {
  const and: Prisma.ProjectTemplateWhereInput[] = [];
  const search = buildSearchWhere(query.q, PROJECT_TEMPLATE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.serviceId) and.push({ serviceId: query.serviceId });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class ProjectTemplatesService {
  constructor(
    private readonly templates: ProjectTemplatesRepository,
    private readonly templateTasks: TemplateTasksRepository,
    private readonly services: ServicesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListProjectTemplatesQueryDto): Promise<PaginatedResponse<ProjectTemplateResponseDto>> {
    const { rows, total } = await this.templates.findPage(user.organizationId, {
      where: buildProjectTemplateFilters(query),
      ...buildListArgs(query, { sortable: PROJECT_TEMPLATE_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toProjectTemplateDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ProjectTemplateResponseDto> {
    return toProjectTemplateDto(await this.templates.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateProjectTemplateDto): Promise<ProjectTemplateResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.assertService(orgId, dto.serviceId, db);
      const { tasks, milestones, ...rest } = dto;
      const created = await this.templates.create(orgId, { ...rest, milestones: (milestones ?? []) as unknown as Prisma.InputJsonValue }, db);
      if (tasks?.length) await this.writeTasks(orgId, created.id, tasks, db);
      const full = await this.templates.findOneOrFail(orgId, created.id, db);
      await this.audit.record({ actor: user, action: 'template.create', entityType: null, entityId: created.id, after: full }, db);
      return toProjectTemplateDto(full);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateProjectTemplateDto): Promise<ProjectTemplateResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.templates.findOneOrFail(orgId, id, db);
      await this.assertService(orgId, dto.serviceId, db);
      const { tasks, milestones, ...rest } = dto;
      await this.templates.update(orgId, id, { ...rest, ...(milestones ? { milestones: milestones as unknown as Prisma.InputJsonValue } : {}) }, db);
      if (tasks) {
        await this.templateTasks.softDeleteAll(orgId, id, db);
        await this.writeTasks(orgId, id, tasks, db);
      }
      const after = await this.templates.findOneOrFail(orgId, id, db);
      await this.audit.record({ actor: user, action: 'template.update', entityType: null, entityId: id, before, after }, db);
      return toProjectTemplateDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.templateTasks.softDeleteAll(orgId, id, db);
      const before = await this.templates.softDelete(orgId, id, db);
      await this.audit.record({ actor: user, action: 'template.delete', entityType: null, entityId: id, before }, db);
    });
  }

  private async writeTasks(orgId: string, templateId: string, tasks: TemplateTaskInputDto[], db: Db): Promise<void> {
    for (const [position, t] of tasks.entries()) {
      await this.templateTasks.create(
        orgId,
        {
          templateId,
          title: t.title,
          description: t.description,
          priority: t.priority ?? 'medium',
          estimateHours: t.estimateHours,
          dueOffsetDays: t.dueOffsetDays ?? 0,
          milestoneName: t.milestoneName,
          checklist: normalizeChecklist(t.checklist) as unknown as Prisma.InputJsonValue,
          labels: t.labels ?? [],
          position,
        },
        db,
      );
    }
  }

  private async assertService(orgId: string, serviceId: string | null | undefined, db: Db): Promise<void> {
    if (serviceId && !(await this.services.exists(orgId, serviceId, db))) {
      throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
    }
  }
}
