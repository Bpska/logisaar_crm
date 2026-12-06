import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ServicesRepository } from '../services/services.repository';
import type { CreateServicePackageDto, ListServicePackagesQueryDto, ServicePackageResponseDto, UpdateServicePackageDto } from './dto/service-package.dto';
import { toServicePackageDto } from './service-packages.mapper';
import { SERVICE_PACKAGE_SEARCH_FIELDS, SERVICE_PACKAGE_SORTABLE, ServicePackagesRepository } from './service-packages.repository';

export function buildServicePackageFilters(query: ListServicePackagesQueryDto): Prisma.ServicePackageWhereInput {
  const and: Prisma.ServicePackageWhereInput[] = [];
  const search = buildSearchWhere(query.q, SERVICE_PACKAGE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.serviceId) and.push({ serviceId: query.serviceId });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  return and.length ? { AND: and } : {};
}

/** Reusable proposal-builder catalogue (name, service, default INR price/qty/unit, GST). */
@Injectable()
export class ServicePackagesService {
  constructor(
    private readonly packages: ServicePackagesRepository,
    private readonly services: ServicesRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  async list(user: RequestUser, query: ListServicePackagesQueryDto): Promise<PaginatedResponse<ServicePackageResponseDto>> {
    const { rows, total } = await this.packages.findPage(user.organizationId, {
      where: buildServicePackageFilters(query),
      ...buildListArgs(query, { sortable: SERVICE_PACKAGE_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toServicePackageDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ServicePackageResponseDto> {
    return toServicePackageDto(await this.packages.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateServicePackageDto): Promise<ServicePackageResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const created = await this.packages.create(orgId, this.toData(dto) as Omit<Prisma.ServicePackageUncheckedCreateInput, 'organizationId'>, db);
      await this.audit.record({ actor: user, action: 'service_package.create', entityType: null, entityId: created.id, after: created }, db);
      return toServicePackageDto(created);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateServicePackageDto): Promise<ServicePackageResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const before = await this.packages.findOneOrFail(orgId, id, db);
      await this.assertRefs(orgId, dto, db);
      const after = await this.packages.update(orgId, id, this.toData(dto), db);
      await this.audit.record({ actor: user, action: 'service_package.update', entityType: null, entityId: id, before, after }, db);
      return toServicePackageDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.packages.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'service_package.delete', entityType: null, entityId: id, before }, db);
    });
  }

  private toData(dto: UpdateServicePackageDto): Prisma.ServicePackageUncheckedUpdateInput {
    const { defaultPriceInr, defaultQty, gstRate, ...rest } = dto;
    return {
      ...rest,
      ...(defaultPriceInr !== undefined ? { defaultPriceInr: new Prisma.Decimal(defaultPriceInr) } : {}),
      ...(defaultQty !== undefined ? { defaultQty: new Prisma.Decimal(defaultQty) } : {}),
      ...(gstRate !== undefined ? { gstRate: new Prisma.Decimal(gstRate) } : {}),
    };
  }

  private async assertRefs(orgId: string, dto: UpdateServicePackageDto, db: Db): Promise<void> {
    if (dto.serviceId && !(await this.services.exists(orgId, dto.serviceId, db))) {
      throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
    }
    if (dto.taxRateId && !(await this.packages.taxExists(orgId, dto.taxRateId, db))) {
      throw new BadRequestException({ message: 'taxRateId not found', details: { field: 'taxRateId' } });
    }
  }
}
