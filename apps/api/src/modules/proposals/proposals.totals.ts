import { Prisma } from '@prisma/client';
import { computeGst } from '../invoices/lib/gst';

type Num = Prisma.Decimal.Value;

export interface LineInput {
  quantity: Num;
  unitPrice: Num;
  /** Absolute INR discount on the whole line (not a percentage). */
  discount?: Num | null;
  /** GST rate in percent, e.g. 18. */
  taxRate?: Num | null;
}

export interface LineAmounts {
  /** quantity x unitPrice */
  gross: Prisma.Decimal;
  /** discount, capped at the gross amount */
  discount: Prisma.Decimal;
  /** gross - discount: stored as `proposal_items.amount` (pre-tax line total) */
  amount: Prisma.Decimal;
  cgst: Prisma.Decimal;
  sgst: Prisma.Decimal;
  igst: Prisma.Decimal;
  tax: Prisma.Decimal;
}

export interface ProposalTotals {
  /** Sum of gross line amounts (before discounts). */
  subtotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  cgstTotal: Prisma.Decimal;
  sgstTotal: Prisma.Decimal;
  igstTotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  /** subtotal - discountTotal + taxTotal */
  total: Prisma.Decimal;
}

export interface GstOptions {
  /** Inter-state supply -> IGST; intra-state (default) -> CGST + SGST (half the rate each). */
  isInterState?: boolean;
}

const round2 = (d: Prisma.Decimal): Prisma.Decimal => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** Pure: normalises a line (paise rounding, discount clamped to [0, gross]) before it enters the GST engine. */
function normalise(line: LineInput): { quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; gross: Prisma.Decimal; discount: Prisma.Decimal; taxRate: Prisma.Decimal } {
  const quantity = new Prisma.Decimal(line.quantity);
  const unitPrice = new Prisma.Decimal(line.unitPrice);
  const gross = round2(quantity.mul(unitPrice));
  const requested = round2(new Prisma.Decimal(line.discount ?? 0));
  const discount = Prisma.Decimal.min(Prisma.Decimal.max(requested, 0), gross);
  return { quantity, unitPrice, gross, discount, taxRate: new Prisma.Decimal(line.taxRate ?? 0) };
}

/**
 * Pure: amounts of one proposal line. The tax split uses the same engine as invoices
 * (`invoices/lib/gst.ts`), so the invoice created on acceptance reconciles to the paisa.
 */
export function computeLine(line: LineInput, opts: GstOptions = {}): LineAmounts {
  const n = normalise(line);
  const [g] = computeGst([{ quantity: n.quantity, unitPrice: n.unitPrice, discount: n.discount, taxRate: n.taxRate }], { isInterState: !!opts.isInterState }).lines;
  const tax = g!.cgstAmount.add(g!.sgstAmount).add(g!.igstAmount);
  return { gross: n.gross, discount: n.discount, amount: g!.taxableAmount, cgst: g!.cgstAmount, sgst: g!.sgstAmount, igst: g!.igstAmount, tax };
}

/**
 * Pure: proposal totals from its lines (CGST+SGST intra-state, IGST inter-state).
 * subtotal = sum(gross), discountTotal = sum(discount), taxTotal = cgst + sgst + igst,
 * total = subtotal - discountTotal + taxTotal.
 */
export function computeTotals(lines: readonly LineInput[], opts: GstOptions = {}): ProposalTotals {
  const normalised = lines.map(normalise);
  const gst = computeGst(
    normalised.map((n) => ({ quantity: n.quantity, unitPrice: n.unitPrice, discount: n.discount, taxRate: n.taxRate })),
    { isInterState: !!opts.isInterState },
  );
  const subtotal = normalised.reduce((acc, n) => acc.add(n.gross), new Prisma.Decimal(0));
  return {
    subtotal,
    discountTotal: gst.discountTotal,
    cgstTotal: gst.cgstTotal,
    sgstTotal: gst.sgstTotal,
    igstTotal: gst.igstTotal,
    taxTotal: gst.taxTotal,
    total: subtotal.sub(gst.discountTotal).add(gst.taxTotal),
  };
}
