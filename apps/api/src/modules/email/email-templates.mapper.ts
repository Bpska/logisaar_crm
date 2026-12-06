import type { EmailTemplateResponseDto } from './dto/email-template.dto';
import type { EmailTemplateRow } from './email-templates.repository';

export function toEmailTemplateDto(row: EmailTemplateRow): EmailTemplateResponseDto {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    subject: row.subject,
    bodyHtml: row.bodyHtml,
    bodyText: row.bodyText,
    variables: row.variables,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
