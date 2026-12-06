import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export interface CreditNoteSettlement {
  balanceDue: Prisma.Decimal;
  amountPaid: Prisma.Decimal;
}

/**
 * Pure: applying a credit note reduces the balance due (like a payment), never the total.
 * The credit amount must be positive and cannot exceed the current balance due.
 */
export function applyCreditNote(
  invoice: { total: Prisma.Decimal; amountPaid: Prisma.Decimal; balanceDue: Prisma.Decimal },
  amount: Prisma.Decimal,
): CreditNoteSettlement {
  if (amount.lte(0)) throw new BadRequestException({ message: 'Credit note amount must be greater than 0', details: { field: 'amount' } });
  if (amount.gt(invoice.balanceDue)) {
    throw new BadRequestException({
      message: `Credit note amount ${amount.toFixed(2)} exceeds the balance due of ${invoice.balanceDue.toFixed(2)}`,
      details: { field: 'amount', balanceDue: invoice.balanceDue.toFixed(2) },
    });
  }
  return { balanceDue: invoice.balanceDue.minus(amount), amountPaid: invoice.amountPaid.plus(amount) };
}

/** `CN-<prefix>-<seq>`, mirroring the invoice numbering stem shape but credit-note specific. */
export function formatCreditNoteNumber(prefix: string, seq: number): string {
  return `CN-${prefix}-${String(seq).padStart(4, '0')}`;
}
