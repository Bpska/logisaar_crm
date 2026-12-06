import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { EntityType, Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { EntityRefsService } from '../entity-refs/entity-refs.service';
import type {
  CreateCustomFieldDto,
  CustomFieldResponseDto,
  CustomFieldValuesResponseDto,
  ListCustomFieldsQueryDto,
  SetCustomFieldValuesDto,
  UpdateCustomFieldDto,
} from './dto/custom-field.dto';
import { toCustomFieldDto, toFieldDefinition } from './custom-fields.mapper';
import { CUSTOM_FIELD_SEARCH_FIELDS, CUSTOM_FIELD_SORTABLE, CustomFieldsRepository, CustomFieldValuesRepository } from './custom-fields.repository';
import { validateCustomFieldValue, validateOptions } from './lib/validate-value';

export function buildCustomFieldFilters(query: ListCustomFieldsQueryDto): Prisma.CustomFieldWhereInput {
  const and: Prisma.CustomFieldWhereInput[] = [];
  const search = buildSearchWhere(query.q, CUSTOM_FIELD_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.entityType) and.push({ entityType: query.entityType });
  if (query.fieldType) and.push({ fieldType: query.fieldType });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class CustomFieldsService {
  constructor(
    private readonly fields: CustomFieldsRepository,
    private readonly values: CustomFieldValuesRepository,
    private readonly refs: EntityRefsService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Definitions -------------------------------------------------------

  async list(user: RequestUser, query: ListCustomFieldsQueryDto): Promise<PaginatedResponse<CustomFieldResponseDto>> {
    const { rows, total } = await this.fields.findPage(user.organizationId, {
      where: buildCustomFieldFilters(query),
      ...buildListArgs(query, { sortable: CUSTOM_FIELD_SORTABLE, defaultSort: 'position,label' }),
    });
    return paginate(rows.map(toCustomFieldDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<CustomFieldResponseDto> {
    return toCustomFieldDto(await this.fields.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateCustomFieldDto): Promise<CustomFieldResponseDto> {
    const optionsError = validateOptions(dto.fieldType, dto.options);
    if (optionsError) throw new BadRequestException({ message: optionsError, details: { field: 'options' } });
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const existing = await this.fields.findAnyByKey(orgId, dto.entityType, dto.key, db);
      if (existing && !existing.deletedAt) {
        throw new ConflictException({ message: `A ${dto.entityType} field with key "${dto.key}" already exists`, details: { field: 'key' } });
      }
      const data = {
        label: dto.label,
        fieldType: dto.fieldType,
        options: (dto.options ?? []) as unknown as Prisma.InputJsonArray,
        isRequired: dto.isRequired ?? false,
        position: dto.position ?? 0,
        helpText: dto.helpText ?? null,
      };
      const row = existing
        ? await this.fields.restore(orgId, existing.id, data, db)
        : await this.fields.create(orgId, { entityType: dto.entityType, key: dto.key, ...data }, db);
      await this.audit.record({ actor: user, action: 'custom_field.create', entityType: null, entityId: row.id, after: row }, db);
      return toCustomFieldDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateCustomFieldDto): Promise<CustomFieldResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.fields.findOneOrFail(user.organizationId, id, db);
      if (dto.options !== undefined) {
        const optionsError = validateOptions(before.fieldType, dto.options);
        if (optionsError) throw new BadRequestException({ message: optionsError, details: { field: 'options' } });
      }
      const { options, ...rest } = dto;
      const after = await this.fields.update(
        user.organizationId,
        id,
        { ...rest, ...(options !== undefined ? { options: options as unknown as Prisma.InputJsonArray } : {}) },
        db,
      );
      await this.audit.record({ actor: user, action: 'custom_field.update', entityType: null, entityId: id, before, after }, db);
      return toCustomFieldDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      await this.fields.findOneOrFail(user.organizationId, id, db);
      await this.values.clearForField(user.organizationId, id, db);
      const before = await this.fields.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'custom_field.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Values ------------------------------------------------------------

  async getValues(user: RequestUser, entityType: EntityType, entityId: string): Promise<CustomFieldValuesResponseDto> {
    const orgId = user.organizationId;
    await this.refs.assertExists(orgId, entityType, entityId);
    const [defs, stored] = await Promise.all([
      this.fields.findMany(orgId, { where: { entityType }, orderBy: [{ position: 'asc' }, { label: 'asc' }, { id: 'asc' }] }),
      this.values.findForEntity(orgId, entityType, entityId),
    ]);
    return this.toValuesResponse(entityType, entityId, defs, stored);
  }

  /** Merge semantics: only the keys present in the body are touched; `null` clears. */
  setValues(user: RequestUser, entityType: EntityType, entityId: string, dto: SetCustomFieldValuesDto): Promise<CustomFieldValuesResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      await this.refs.assertExists(orgId, entityType, entityId, db);
      const defs = await this.fields.findMany(orgId, { where: { entityType }, orderBy: [{ position: 'asc' }, { label: 'asc' }, { id: 'asc' }] }, db);
      const byKey = new Map(defs.map((d) => [d.key, d]));

      const errors: { field: string; message: string }[] = [];
      const writes: { def: (typeof defs)[number]; value: unknown }[] = [];
      for (const [key, raw] of Object.entries(dto.values)) {
        const def = byKey.get(key);
        if (!def) {
          errors.push({ field: key, message: `Unknown custom field "${key}" for ${entityType}` });
          continue;
        }
        const result = validateCustomFieldValue(toFieldDefinition(def), raw);
        if (result.ok) writes.push({ def, value: result.value });
        else errors.push({ field: key, message: result.error });
      }
      if (errors.length) throw new BadRequestException({ message: 'Invalid custom field values', details: errors });

      const before = await this.values.findForEntity(orgId, entityType, entityId, db);
      for (const { def, value } of writes) {
        if (value === null) await this.values.clear(orgId, def.id, entityId, db);
        else await this.values.upsert(orgId, def.id, entityType, entityId, value as Prisma.InputJsonValue, db);
      }
      const after = await this.values.findForEntity(orgId, entityType, entityId, db);
      if (writes.length) {
        const snap = (rows: typeof after) => Object.fromEntries(rows.map((r) => [defs.find((d) => d.id === r.customFieldId)?.key ?? r.customFieldId, r.value]));
        await this.audit.record(
          { actor: user, action: 'custom_field_values.update', entityType, entityId, before: snap(before), after: snap(after) },
          db,
        );
      }
      return this.toValuesResponse(entityType, entityId, defs, after);
    });
  }

  private toValuesResponse(
    entityType: EntityType,
    entityId: string,
    defs: Awaited<ReturnType<CustomFieldsRepository['findMany']>>,
    stored: { customFieldId: string; value: Prisma.JsonValue }[],
  ): CustomFieldValuesResponseDto {
    const byField = new Map(stored.map((s) => [s.customFieldId, s.value]));
    return {
      entityType,
      entityId,
      values: Object.fromEntries(defs.map((d) => [d.key, byField.get(d.id) ?? null])),
      fields: defs.map(toCustomFieldDto),
    };
  }
}
