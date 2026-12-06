import { Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import type { CreateTaxDto, ListTaxesQueryDto, TaxResponseDto, UpdateTaxDto } from './dto/tax.dto';
import { toTaxDto } from './taxes.mapper';
import { TAX_SEARCH_FIELDS, TAX_SORTABLE, TaxesRepository } from './taxes.repository';

export function buildTaxFilters(query: ListTaxesQueryDto): Prisma.TaxWhereInput {
  const and: Prisma.TaxWhereInput[] = [];
  const search = buildSearchWhere(query.q, TAX_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.type?.length) and.push({ type: { in: query.type } });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  if (query.hsnSac) and.push({ hsnSac: query.hsnSac });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class TaxesService {
  constructor(
    private readonly taxes: TaxesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListTaxesQueryDto): Promise<PaginatedResponse<TaxResponseDto>> {
    const { rows, total } = await this.taxes.findPage(user.organizationId, {
      where: buildTaxFilters(query),
      ...buildListArgs(query, { sortable: TAX_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toTaxDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<TaxResponseDto> {
    return toTaxDto(await this.taxes.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateTaxDto): Promise<TaxResponseDto> {
    return this.tx.run(async (db) => {
      const row = await this.taxes.create(user.organizationId, { ...dto, rate: new Prisma.Decimal(dto.rate) }, db);
      await this.audit.record({ actor: user, action: 'tax.create', entityType: null, entityId: row.id, after: row }, db);
      return toTaxDto(row);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateTaxDto): Promise<TaxResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.taxes.findOneOrFail(user.organizationId, id, db);
      const { rate, ...rest } = dto;
      const after = await this.taxes.update(user.organizationId, id, { ...rest, ...(rate !== undefined ? { rate: new Prisma.Decimal(rate) } : {}) }, db);
      await this.audit.record({ actor: user, action: 'tax.update', entityType: null, entityId: id, before, after }, db);
      return toTaxDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.taxes.findOneOrFail(user.organizationId, id, db);
      // (organization_id, name) is unique even for soft-deleted rows: free the name for re-use.
      await this.taxes.update(user.organizationId, id, { deletedAt: new Date(), isActive: false, name: `${before.name} (deleted ${id.slice(0, 8)})`.slice(0, 120) }, db);
      await this.audit.record({ actor: user, action: 'tax.delete', entityType: null, entityId: id, before }, db);
    });
  }
}
