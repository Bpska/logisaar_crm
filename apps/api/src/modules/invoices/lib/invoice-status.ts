import { ConflictException } from '@nestjs/common';
import type { InvoiceStatus } from '@prisma/client';
import { Prisma } from '@prisma/client';

/** Statuses in which money can still be collected. */
export const COLLECTIBLE_STATUSES: readonly InvoiceStatus[] = ['sent', 'partially_paid', 'overdue'];

/** Statuses that count as "outstanding" for overdue detection. */
export const OPEN_STATUSES: readonly InvoiceStatus[] = ['sent', 'partially_paid'];

export const ALLOWED_TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  draft: ['sent', 'void'],
  sent: ['partially_paid', 'paid', 'overdue', 'void'],
  partially_paid: ['paid', 'overdue', 'void'],
  overdue: ['partially_paid', 'paid', 'void'],
  paid: [],
  void: [],
};

export function assertTransition(from: InvoiceStatus, to: InvoiceStatus): void {
  if (!ALLOWED_TRANSITIONS[from].includes(to)) {
    throw new ConflictException({ message: `Cannot move invoice from ${from} to ${to}`, details: { from, to } });
  }
}

export interface SettlementResult {
  amountPaid: Prisma.Decimal;
  balanceDue: Prisma.Decimal;
  status: InvoiceStatus;
  paid: boolean;
}

/**
 * Status after a payment. `settled` (cash + TDS) counts towards amountPaid.
 * paid when balance <= 0; an overdue invoice stays overdue until fully paid; otherwise partially_paid.
 */
export function applyPayment(
  invoice: { status: InvoiceStatus; total: Prisma.Decimal; amountPaid: Prisma.Decimal },
  settled: Prisma.Decimal,
): SettlementResult {
  const amountPaid = invoice.amountPaid.plus(settled);
  const balance = invoice.total.minus(amountPaid);
  if (balance.lte(0)) return { amountPaid, balanceDue: new Prisma.Decimal(0), status: 'paid', paid: true };
  return { amountPaid, balanceDue: balance, status: invoice.status === 'overdue' ? 'overdue' : 'partially_paid', paid: false };
}
