import type { ContactResponseDto } from './dto/contact.dto';
import type { ContactRow } from './contacts.repository';

export function toContactDto(row: ContactRow): ContactResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    clientId: row.clientId,
    client: row.client,
    companyId: row.companyId,
    company: row.company,
    leadId: row.leadId,
    firstName: row.firstName,
    lastName: row.lastName,
    fullName: [row.firstName, row.lastName].filter(Boolean).join(' '),
    email: row.email,
    phone: row.phone,
    whatsappNumber: row.whatsappNumber,
    designation: row.designation,
    isPrimary: row.isPrimary,
    whatsappOptIn: row.whatsappOptIn,
    emailOptIn: row.emailOptIn,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
