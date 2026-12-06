import type { CreditNoteResponseDto } from './dto/credit-note.dto';
import type { CreditNoteRow } from './credit-notes.repository';

export function toCreditNoteDto(row: CreditNoteRow): CreditNoteResponseDto {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    invoice: row.invoice,
    number: row.number,
    amount: row.amount.toFixed(2),
    reason: row.reason,
    createdAt: row.createdAt.toISOString(),
  };
}
