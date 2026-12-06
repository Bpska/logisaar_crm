import { decimalToString, isoOrNull, toUserRef } from '../../common/mapping/serialize';
import { weightedValue } from './deals.forecast';
import type { DealResponseDto, PipelineResponseDto, PipelineStageResponseDto } from './dto/deal.dto';
import type { DealRow, PipelineRow } from './deals.repository';

export function toDealDto(row: DealRow): DealResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    title: row.title,
    pipelineId: row.pipelineId,
    stageId: row.stageId,
    stage: row.stage,
    ownerId: row.ownerId,
    owner: toUserRef(row.owner),
    leadId: row.leadId,
    lead: row.lead,
    clientId: row.clientId,
    client: row.client,
    companyId: row.companyId,
    company: row.company,
    contactId: row.contactId,
    contact: row.contact ? { id: row.contact.id, name: [row.contact.firstName, row.contact.lastName].filter(Boolean).join(' ') } : null,
    serviceType: row.serviceType,
    valueInr: decimalToString(row.valueInr) ?? '0.00',
    probability: row.probability,
    weightedValueInr: weightedValue(row.valueInr, row.probability).toFixed(2),
    expectedClose: isoOrNull(row.expectedClose),
    status: row.status,
    position: row.position,
    wonAt: isoOrNull(row.wonAt),
    lostAt: isoOrNull(row.lostAt),
    lostReason: row.lostReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toStageDto(row: PipelineRow['stages'][number]): PipelineStageResponseDto {
  return {
    id: row.id,
    pipelineId: row.pipelineId,
    name: row.name,
    position: row.position,
    probability: row.probability,
    isWon: row.isWon,
    isLost: row.isLost,
    color: row.color,
  };
}

export function toPipelineDto(row: PipelineRow): PipelineResponseDto {
  return {
    id: row.id,
    name: row.name,
    isDefault: row.isDefault,
    stages: row.stages.map(toStageDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
