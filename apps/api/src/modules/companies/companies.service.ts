import { Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { toCompanyDto } from './companies.mapper';
import { COMPANY_SEARCH_FIELDS, COMPANY_SORTABLE, CompaniesRepository } from './companies.repository';
import type { CompanyResponseDto, CreateCompanyDto, ListCompaniesQueryDto, UpdateCompanyDto } from './dto/company.dto';

export function buildCompanyFilters(query: ListCompaniesQueryDto): Prisma.CompanyWhereInput {
  const and: Prisma.CompanyWhereInput[] = [];
  const search = buildSearchWhere(query.q, COMPANY_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.industry) and.push({ industry: { contains: query.industry, mode: 'insensitive' } });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class CompaniesService {
  constructor(
    private readonly companies: CompaniesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListCompaniesQueryDto): Promise<PaginatedResponse<CompanyResponseDto>> {
    const { rows, total } = await this.companies.findPage(user.organizationId, {
      where: buildCompanyFilters(query),
      ...buildListArgs(query, { sortable: COMPANY_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toCompanyDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<CompanyResponseDto> {
    return toCompanyDto(await this.companies.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateCompanyDto): Promise<CompanyResponseDto> {
    return this.tx.run(async (db) => {
      const created = await this.companies.create(user.organizationId, dto, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'company', entityId: created.id, after: created }, db);
      return toCompanyDto(created);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateCompanyDto): Promise<CompanyResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.companies.findOneOrFail(user.organizationId, id, db);
      const after = await this.companies.update(user.organizationId, id, dto, db);
      await this.audit.record({ actor: user, action: 'update', entityType: 'company', entityId: id, before, after }, db);
      return toCompanyDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.companies.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'delete', entityType: 'company', entityId: id, before }, db);
    });
  }
}
