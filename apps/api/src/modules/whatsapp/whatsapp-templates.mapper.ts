import { isoOrNull } from '../../common/mapping/serialize';
import type { WhatsappTemplateResponseDto } from './dto/whatsapp-template.dto';
import type { WhatsappTemplateRow } from './whatsapp-templates.repository';

export function toWhatsappTemplateDto(row: WhatsappTemplateRow): WhatsappTemplateResponseDto {
  return {
    id: row.id,
    name: row.name,
    language: row.language,
    category: row.category,
    bodyText: row.bodyText,
    bodyHtml: row.bodyText,
    components: Array.isArray(row.components) ? (row.components as Record<string, unknown>[]) : [],
    variables: row.variables,
    approvalStatus: row.approvalStatus,
    providerTemplateId: row.providerTemplateId,
    rejectionReason: row.rejectionReason,
    submittedAt: isoOrNull(row.submittedAt),
    approvedAt: isoOrNull(row.approvedAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
