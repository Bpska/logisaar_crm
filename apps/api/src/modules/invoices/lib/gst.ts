import { Prisma } from '@prisma/client';

type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;

/** Round to 2 decimals, half-up (the convention for Indian GST invoices). No float math anywhere in this file. */
export const round2 = (v: Prisma.Decimal.Value): Decimal => new D(v).toDecimalPlaces(2, HALF_UP);

export interface GstLineInput {
  quantity: Prisma.Decimal.Value;
  unitPrice: Prisma.Decimal.Value;
  /** Absolute discount on the line (INR), default 0. */
  discount?: Prisma.Decimal.Value;
  /** Total GST rate in percent (e.g. 18). Split half/half into CGST+SGST when intra-state. */
  taxRate: Prisma.Decimal.Value;
}

export interface GstLineResult {
  quantity: Decimal;
  unitPrice: Decimal;
  discount: Decimal;
  taxableAmount: Decimal;
  taxRate: Decimal;
  cgstAmount: Decimal;
  sgstAmount: Decimal;
  igstAmount: Decimal;
  total: Decimal;
}

export interface GstTotals {
  lines: GstLineResult[];
  /** Sum of taxable amounts (after line discounts). */
  subtotal: Decimal;
  discountTotal: Decimal;
  cgstTotal: Decimal;
  sgstTotal: Decimal;
  igstTotal: Decimal;
  taxTotal: Decimal;
  /** subtotal + taxTotal */
  total: Decimal;
}

/**
 * Intra-state supply (supplier state == place of supply) -> CGST + SGST; otherwise IGST.
 * If either state code is unknown the supply is treated as intra-state (no basis to charge IGST).
 */
export function isInterStateSupply(orgStateCode: string | null | undefined, placeOfSupplyStateCode: string | null | undefined): boolean {
  const a = orgStateCode?.trim();
  const b = placeOfSupplyStateCode?.trim();
  return Boolean(a && b && a !== b);
}

/**
 * Pure GST engine. Per line: taxable = round2(qty * price - discount); tax is computed on the line
 * (CGST = SGST = round2(taxable * rate / 200), IGST = round2(taxable * rate / 100)) so that every
 * stored line total reconciles exactly with the invoice totals. Different rates per line are supported.
 */
export function computeGst(lines: GstLineInput[], opts: { isInterState: boolean }): GstTotals {
  const out: GstLineResult[] = lines.map((l) => {
    const quantity = new D(l.quantity);
    const unitPrice = new D(l.unitPrice);
    const discount = new D(l.discount ?? 0);
    const rate = new D(l.taxRate);
    if (quantity.isNegative() || unitPrice.isNegative() || discount.isNegative() || rate.isNegative()) {
      throw new RangeError('GST line values must be non-negative');
    }
    const gross = round2(quantity.mul(unitPrice));
    const taxable = gross.minus(round2(discount));
    if (taxable.isNegative()) throw new RangeError('Line discount exceeds line amount');
    const half = round2(taxable.mul(rate).div(200));
    const full = round2(taxable.mul(rate).div(100));
    const cgst = opts.isInterState ? new D(0) : half;
    const sgst = opts.isInterState ? new D(0) : half;
    const igst = opts.isInterState ? full : new D(0);
    return {
      quantity,
      unitPrice,
      discount: round2(discount),
      taxableAmount: taxable,
      taxRate: rate,
      cgstAmount: cgst,
      sgstAmount: sgst,
      igstAmount: igst,
      total: taxable.plus(cgst).plus(sgst).plus(igst),
    };
  });
  const sum = (pick: (l: GstLineResult) => Decimal) => out.reduce((acc, l) => acc.plus(pick(l)), new D(0));
  const subtotal = sum((l) => l.taxableAmount);
  const cgstTotal = sum((l) => l.cgstAmount);
  const sgstTotal = sum((l) => l.sgstAmount);
  const igstTotal = sum((l) => l.igstAmount);
  const taxTotal = cgstTotal.plus(sgstTotal).plus(igstTotal);
  return {
    lines: out,
    subtotal,
    discountTotal: sum((l) => l.discount),
    cgstTotal,
    sgstTotal,
    igstTotal,
    taxTotal,
    total: subtotal.plus(taxTotal),
  };
}

/** GST state codes -> names, used to render `placeOfSupply` as e.g. "21-Odisha". */
export const GST_STATES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka', '30': 'Goa',
  '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry', '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory',
};

/** "21-Odisha" | "21" -> "21"; anything else -> null. */
export function stateCodeFrom(placeOfSupply: string | null | undefined): string | null {
  const m = /^\s*(\d{2})(?:\b|-|\s|$)/.exec(placeOfSupply ?? '');
  return m?.[1] ?? null;
}

export function placeOfSupplyLabel(stateCode: string | null | undefined): string | null {
  if (!stateCode) return null;
  const name = GST_STATES[stateCode];
  return name ? `${stateCode}-${name}` : stateCode;
}
