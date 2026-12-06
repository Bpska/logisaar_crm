import type { Service } from '@prisma/client';
import { decimalToString, isoOrNull } from '../../common/mapping/serialize';
import type { ClientServiceResponseDto, RetainerPeriodResponseDto, ServiceResponseDto } from './dto/service.dto';
import type { ClientServiceRow, RetainerPeriodRow } from './services.repository';

export function toRetainerPeriodDto(row: RetainerPeriodRow): RetainerPeriodResponseDto {
  return {
    id: row.id,
    clientServiceId: row.clientServiceId,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    hoursIncluded: row.hoursIncluded.toNumber(),
  };
}

export function toServiceDto(row: Service): ServiceResponseDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    description: row.description,
    sacCode: row.sacCode,
    defaultPrice: decimalToString(row.defaultPrice),
    billingType: row.billingType,
    defaultTaxId: row.defaultTaxId,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toClientServiceDto(row: ClientServiceRow): ClientServiceResponseDto {
  return {
    id: row.id,
    clientId: row.clientId,
    client: row.client,
    serviceId: row.serviceId,
    service: row.service,
    billingType: row.billingType,
    frequency: row.frequency,
    amount: row.amount.toFixed(2),
    startDate: row.startDate.toISOString(),
    endDate: isoOrNull(row.endDate),
    status: row.status,
    scope: row.scope,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
