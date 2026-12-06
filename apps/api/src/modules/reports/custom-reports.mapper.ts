import { isoOrNull, jsonObject } from '../../common/mapping/serialize';
import type { CustomReportRow } from './custom-reports.repository';
import type { CustomReportResponseDto } from './dto/custom-report.dto';
import type { ScheduledReportResponseDto } from './dto/scheduled-report.dto';
import type { ScheduledReportRow } from './scheduled-reports.repository';

export function toCustomReportDto(row: CustomReportRow): CustomReportResponseDto {
  return {
    id: row.id,
    name: row.name,
    entity: row.entity,
    fields: row.fields,
    filters: row.filters === null ? null : jsonObject(row.filters),
    groupBy: row.groupBy,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toScheduledReportDto(row: ScheduledReportRow): ScheduledReportResponseDto {
  return {
    id: row.id,
    name: row.name,
    reportType: row.reportType,
    filters: row.filters === null ? null : jsonObject(row.filters),
    recipients: row.recipients,
    frequency: row.frequency,
    format: row.format,
    lastRunAt: isoOrNull(row.lastRunAt),
    nextRunAt: row.nextRunAt.toISOString(),
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
