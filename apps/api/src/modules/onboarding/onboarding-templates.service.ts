import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ServicesRepository } from '../services/services.repository';
import type {
  CreateOnboardingTemplateDto,
  ListOnboardingTemplatesQueryDto,
  OnboardingTemplateItemInputDto,
  OnboardingTemplateResponseDto,
  UpdateOnboardingTemplateDto,
} from './dto/onboarding.dto';
import { toTemplateDto } from './onboarding.mapper';
import {
  ONBOARDING_TEMPLATE_SEARCH_FIELDS,
  ONBOARDING_TEMPLATE_SORTABLE,
  OnboardingTemplateItemsRepository,
  OnboardingTemplatesRepository,
} from './onboarding.repository';

export function buildTemplateFilters(query: ListOnboardingTemplatesQueryDto): Prisma.OnboardingTemplateWhereInput {
  const and: Prisma.OnboardingTemplateWhereInput[] = [];
  const search = buildSearchWhere(query.q, ONBOARDING_TEMPLATE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.serviceId) and.push({ serviceId: query.serviceId });
  if (query.isDefault !== undefined) and.push({ isDefault: query.isDefault });
  return and.length ? { AND: and } : {};
}

function itemRows(templateId: string, items: readonly OnboardingTemplateItemInputDto[]): Omit<Prisma.OnboardingTemplateItemUncheckedCreateInput, 'organizationId'>[] {
  return items.map((it, position) => ({
    templateId,
    title: it.title.trim(),
    description: it.description ?? null,
    position,
    isRequired: it.isRequired ?? true,
    requiresClientInput: it.requiresClientInput ?? false,
    dueOffsetDays: it.dueOffsetDays ?? 0,
  }));
}

@Injectable()
export class OnboardingTemplatesService {
  constructor(
    private readonly templates: OnboardingTemplatesRepository,
    private readonly templateItems: OnboardingTemplateItemsRepository,
    private readonly services: ServicesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListOnboardingTemplatesQueryDto): Promise<PaginatedResponse<OnboardingTemplateResponseDto>> {
    const { rows, total } = await this.templates.findPage(user.organizationId, {
      where: buildTemplateFilters(query),
      ...buildListArgs(query, { sortable: ONBOARDING_TEMPLATE_SORTABLE, defaultSort: '-isDefault,name' }),
    });
    return paginate(rows.map(toTemplateDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<OnboardingTemplateResponseDto> {
    return toTemplateDto(await this.templates.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateOnboardingTemplateDto): Promise<OnboardingTemplateResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.assertValid(orgId, dto.name, dto.serviceId, null, db);
      const created = await this.templates.create(
        orgId,
        { name: dto.name.trim(), description: dto.description ?? null, serviceId: dto.serviceId ?? null, isDefault: dto.isDefault ?? false },
        db,
      );
      await this.templateItems.createMany(orgId, itemRows(created.id, dto.items), db);
      if (created.isDefault) await this.templates.clearDefault(orgId, created.id, db);
      const full = await this.templates.findOneOrFail(orgId, created.id, db);
      await this.audit.record(
        { actor: user, action: 'onboarding_template.create', entityType: null, entityId: full.id, after: { ...full, itemCount: full.items.length } },
        db,
      );
      return toTemplateDto(full);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateOnboardingTemplateDto): Promise<OnboardingTemplateResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.templates.findOneOrFail(orgId, id, db);
      await this.assertValid(orgId, dto.name, dto.serviceId, id, db);
      await this.templates.update(
        orgId,
        id,
        {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.serviceId !== undefined ? { serviceId: dto.serviceId } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        },
        db,
      );
      if (dto.isDefault) await this.templates.clearDefault(orgId, id, db);
      if (dto.items) {
        await this.templateItems.softDeleteAll(orgId, id, db);
        await this.templateItems.createMany(orgId, itemRows(id, dto.items), db);
      }
      const after = await this.templates.findOneOrFail(orgId, id, db);
      await this.audit.record(
        {
          actor: user,
          action: 'onboarding_template.update',
          entityType: null,
          entityId: id,
          before: { ...before, itemTitles: before.items.map((i) => i.title) },
          after: { ...after, itemTitles: after.items.map((i) => i.title) },
        },
        db,
      );
      return toTemplateDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.templates.findOneOrFail(orgId, id, db);
      await this.templateItems.softDeleteAll(orgId, id, db);
      await this.templates.softDelete(orgId, id, db);
      await this.audit.record({ actor: user, action: 'onboarding_template.delete', entityType: null, entityId: id, before }, db);
    });
  }

  private async assertValid(orgId: string, name: string | undefined, serviceId: string | null | undefined, exceptId: string | null, db: Db): Promise<void> {
    if (name !== undefined && (await this.templates.nameTaken(orgId, name.trim(), exceptId, db))) {
      throw new ConflictException({ message: 'An onboarding template with this name already exists', details: { field: 'name' } });
    }
    if (serviceId && !(await this.services.exists(orgId, serviceId, db))) {
      throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
    }
  }
}
