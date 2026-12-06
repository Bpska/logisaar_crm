import { BadRequestException, Injectable } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { money } from '../../common/mapping/money';
import { buildListArgs, buildSearchWhere, paginate } from '../../common/pagination/pagination';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import type {
  ClientServiceResponseDto,
  CreateClientServiceDto,
  CreateRetainerPeriodDto,
  CreateServiceDto,
  ListClientServicesQueryDto,
  ListServicesQueryDto,
  RetainerPeriodResponseDto,
  RetainerUsageResponseDto,
  ServiceResponseDto,
  UpdateClientServiceDto,
  UpdateServiceDto,
} from './dto/service.dto';
import { toClientServiceDto, toRetainerPeriodDto, toServiceDto } from './services.mapper';
import { currentRetainerPeriod, computeRetainerUsage } from './retainer';
import {
  CLIENT_SERVICE_SEARCH_FIELDS,
  CLIENT_SERVICE_SORTABLE,
  ClientServicesRepository,
  RetainerPeriodsRepository,
  SERVICE_SEARCH_FIELDS,
  SERVICE_SORTABLE,
  ServicesRepository,
} from './services.repository';

export function buildServiceFilters(query: ListServicesQueryDto): Prisma.ServiceWhereInput {
  const and: Prisma.ServiceWhereInput[] = [];
  const search = buildSearchWhere(query.q, SERVICE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.type) and.push({ type: { in: query.type } });
  if (query.isActive !== undefined) and.push({ isActive: query.isActive });
  return and.length ? { AND: and } : {};
}

export function buildClientServiceFilters(query: ListClientServicesQueryDto): Prisma.ClientServiceWhereInput {
  const and: Prisma.ClientServiceWhereInput[] = [];
  const search = buildSearchWhere(query.q, CLIENT_SERVICE_SEARCH_FIELDS);
  if (search) and.push(search);
  if (query.clientId) and.push({ clientId: query.clientId });
  if (query.serviceId) and.push({ serviceId: query.serviceId });
  if (query.status) and.push({ status: { in: query.status } });
  if (query.billingType) and.push({ billingType: query.billingType });
  return and.length ? { AND: and } : {};
}

@Injectable()
export class ServicesService {
  constructor(
    private readonly services: ServicesRepository,
    private readonly clientServices: ClientServicesRepository,
    private readonly retainerPeriods: RetainerPeriodsRepository,
    private readonly clients: ClientsRepository,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  // ----- Catalogue ---------------------------------------------------------

  async list(user: RequestUser, query: ListServicesQueryDto): Promise<PaginatedResponse<ServiceResponseDto>> {
    const { rows, total } = await this.services.findPage(user.organizationId, {
      where: buildServiceFilters(query),
      ...buildListArgs(query, { sortable: SERVICE_SORTABLE, defaultSort: 'name' }),
    });
    return paginate(rows.map(toServiceDto), total, query);
  }

  async get(user: RequestUser, id: string): Promise<ServiceResponseDto> {
    return toServiceDto(await this.services.findOneOrFail(user.organizationId, id));
  }

  create(user: RequestUser, dto: CreateServiceDto): Promise<ServiceResponseDto> {
    return this.tx.run(async (db) => {
      const created = await this.services.create(user.organizationId, { ...dto, defaultPrice: money(dto.defaultPrice) }, db);
      await this.audit.record({ actor: user, action: 'create', entityType: null, entityId: created.id, after: created }, db);
      return toServiceDto(created);
    });
  }

  update(user: RequestUser, id: string, dto: UpdateServiceDto): Promise<ServiceResponseDto> {
    return this.tx.run(async (db) => {
      const before = await this.services.findOneOrFail(user.organizationId, id, db);
      const after = await this.services.update(user.organizationId, id, { ...dto, defaultPrice: money(dto.defaultPrice) }, db);
      await this.audit.record({ actor: user, action: 'service.update', entityType: null, entityId: id, before, after }, db);
      return toServiceDto(after);
    });
  }

  remove(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.services.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'service.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Client services ---------------------------------------------------

  async listClientServices(user: RequestUser, query: ListClientServicesQueryDto): Promise<PaginatedResponse<ClientServiceResponseDto>> {
    const { rows, total } = await this.clientServices.findPage(user.organizationId, {
      where: buildClientServiceFilters(query),
      ...buildListArgs(query, { sortable: CLIENT_SERVICE_SORTABLE, defaultSort: '-startDate' }),
    });
    return paginate(rows.map(toClientServiceDto), total, query);
  }

  async getClientService(user: RequestUser, id: string): Promise<ClientServiceResponseDto> {
    return toClientServiceDto(await this.clientServices.findOneOrFail(user.organizationId, id));
  }

  createClientService(user: RequestUser, dto: CreateClientServiceDto): Promise<ClientServiceResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      if (!(await this.clients.exists(orgId, dto.clientId, db))) {
        throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
      }
      if (!(await this.services.exists(orgId, dto.serviceId, db))) {
        throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
      }
      this.assertBilling(dto.billingType, dto.frequency, dto.startDate, dto.endDate);
      const created = await this.clientServices.create(orgId, { ...dto, amount: new Prisma.Decimal(dto.amount) }, db);
      await this.audit.record({ actor: user, action: 'client_service.create', entityType: null, entityId: created.id, after: created }, db);
      return toClientServiceDto(created);
    });
  }

  updateClientService(user: RequestUser, id: string, dto: UpdateClientServiceDto): Promise<ClientServiceResponseDto> {
    return this.tx.run(async (db) => {
      const orgId = user.organizationId;
      const before = await this.clientServices.findOneOrFail(orgId, id, db);
      if (dto.serviceId && !(await this.services.exists(orgId, dto.serviceId, db))) {
        throw new BadRequestException({ message: 'serviceId not found', details: { field: 'serviceId' } });
      }
      if (dto.clientId && !(await this.clients.exists(orgId, dto.clientId, db))) {
        throw new BadRequestException({ message: 'clientId not found', details: { field: 'clientId' } });
      }
      this.assertBilling(
        dto.billingType ?? before.billingType,
        dto.frequency === undefined ? before.frequency : dto.frequency,
        dto.startDate ?? before.startDate,
        dto.endDate === undefined ? before.endDate : dto.endDate,
      );
      const { amount, ...rest } = dto;
      const after = await this.clientServices.update(orgId, id, { ...rest, ...(amount !== undefined ? { amount: new Prisma.Decimal(amount) } : {}) }, db);
      await this.audit.record({ actor: user, action: 'client_service.update', entityType: null, entityId: id, before, after }, db);
      return toClientServiceDto(after);
    });
  }

  removeClientService(user: RequestUser, id: string): Promise<void> {
    return this.tx.run(async (db) => {
      const before = await this.clientServices.softDelete(user.organizationId, id, db);
      await this.audit.record({ actor: user, action: 'client_service.delete', entityType: null, entityId: id, before }, db);
    });
  }

  // ----- Retainer tracking ---------------------------------------------------

  async createRetainerPeriod(user: RequestUser, clientServiceId: string, dto: CreateRetainerPeriodDto): Promise<RetainerPeriodResponseDto> {
    const orgId = user.organizationId;
    return this.tx.run(async (db) => {
      const clientService = await this.clientServices.findOneOrFail(orgId, clientServiceId, db);
      if (clientService.billingType !== 'retainer') {
        throw new BadRequestException({ message: 'Retainer periods can only be added to retainer client services', details: { field: 'clientServiceId' } });
      }
      if (dto.periodEnd <= dto.periodStart) {
        throw new BadRequestException({ message: 'periodEnd must be after periodStart', details: { field: 'periodEnd' } });
      }
      const created = await this.retainerPeriods.create(
        orgId,
        { clientServiceId, periodStart: dto.periodStart, periodEnd: dto.periodEnd, hoursIncluded: new Prisma.Decimal(dto.hoursIncluded) },
        db,
      );
      await this.audit.record({ actor: user, action: 'retainer_period.create', entityType: null, entityId: created.id, after: created }, db);
      return toRetainerPeriodDto(created);
    });
  }

  /** `GET /client-services/:id/retainer`: hours used vs included for the period containing today (else the latest). */
  async getRetainerUsage(user: RequestUser, clientServiceId: string, now: Date = new Date()): Promise<RetainerUsageResponseDto> {
    const orgId = user.organizationId;
    const clientService = await this.clientServices.findOneOrFail(orgId, clientServiceId);
    const periods = await this.retainerPeriods.findMany(orgId, { where: { clientServiceId }, orderBy: { periodStart: 'desc' } });
    const period = currentRetainerPeriod(periods, now);
    if (!period) {
      return { clientServiceId, period: null, hoursIncluded: 0, hoursUsed: 0, hoursRemaining: 0, percentUsed: 0 };
    }
    const minutes = await this.retainerPeriods.minutesLogged(orgId, clientService.clientId, period.periodStart, period.periodEnd);
    const usage = computeRetainerUsage(period.hoursIncluded.toNumber(), minutes);
    return { clientServiceId, period: toRetainerPeriodDto(period), ...usage };
  }

  private assertBilling(billingType: string, frequency: string | null | undefined, start: Date, end: Date | null | undefined): void {
    if (billingType === 'retainer' && !frequency) {
      throw new BadRequestException({ message: 'frequency is required for retainers', details: { field: 'frequency' } });
    }
    if (end && end < start) {
      throw new BadRequestException({ message: 'endDate must not be before startDate', details: { field: 'endDate' } });
    }
  }
}
