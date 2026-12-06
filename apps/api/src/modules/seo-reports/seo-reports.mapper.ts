import { isoOrNull, jsonObject, toUserRef } from '../../common/mapping/serialize';
import type { SeoReportResponseDto } from './dto/seo-report.dto';
import type { SeoReportRow } from './seo-reports.repository';

export function toSeoReportDto(row: SeoReportRow): SeoReportResponseDto {
  return {
    id: row.id,
    clientId: row.clientId,
    client: row.client ? { id: row.client.id, name: row.client.name } : null,
    period: row.period,
    metrics: jsonObject(row.metrics),
    reportUrl: row.reportUrl,
    fileId: row.fileId,
    publishedAt: isoOrNull(row.publishedAt),
    createdBy: toUserRef(row.createdBy),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
