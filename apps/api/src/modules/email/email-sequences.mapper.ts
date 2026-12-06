import { isoOrNull, jsonObject } from '../../common/mapping/serialize';
import type { EmailSequenceEnrollmentResponseDto, EmailSequenceResponseDto } from './dto/email-sequence.dto';
import type { EmailSequenceEnrollmentRow, EmailSequenceRow } from './email-sequences.repository';

export function toEmailSequenceDto(row: EmailSequenceRow): EmailSequenceResponseDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    steps: row.steps.map((s) => ({ id: s.id, order: s.order, delayHours: s.delayHours, emailTemplateId: s.emailTemplateId, condition: jsonObject(s.condition) })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toEnrollmentDto(row: EmailSequenceEnrollmentRow): EmailSequenceEnrollmentResponseDto {
  return {
    id: row.id,
    sequenceId: row.sequenceId,
    clientId: row.clientId,
    contactId: row.contactId,
    leadId: row.leadId,
    email: row.email,
    status: row.status,
    currentStep: row.currentStep,
    nextSendAt: isoOrNull(row.nextSendAt),
    stoppedReason: row.stoppedReason,
    enrolledAt: row.enrolledAt.toISOString(),
    completedAt: isoOrNull(row.completedAt),
  };
}
