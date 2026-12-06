/**
 * Client-side mirror of the API's proposal GST maths (apps/api/src/modules/invoices/lib/gst.ts),
 * computed in integer paise so the builder preview matches the saved totals to the paisa.
 * Intra-state: CGST = SGST = round(taxable x rate / 200) per line; inter-state: IGST = round(taxable x rate / 100).
 */
export interface GstLineInput {
  quantity: string | number;
  unitPrice: string | number;
  discount?: string | number | null;
  taxRate?: string | number | null;
}

export interface GstLine {
  gross: number;
  discount: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

export interface GstTotals {
  lines: GstLine[];
  subtotal: number;
  discountTotal: number;
  taxable: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  total: number;
}

const num = (v: string | number | null | undefined): number => {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** Half-up rounding of a non-negative amount to whole paise. */
const toPaise = (rupees: number): number => Math.round(rupees * 100 + 1e-7);
const rupees = (paise: number): number => paise / 100;

/** Supplier state vs place of supply; unknown on either side = intra-state (no basis for IGST). */
export function isInterState(orgStateCode?: string | null, placeOfSupplyStateCode?: string | null): boolean {
  const a = orgStateCode?.trim();
  const b = placeOfSupplyStateCode?.trim().slice(0, 2);
  return Boolean(a && b && a !== b);
}

export function computeLine(line: GstLineInput, interState: boolean): GstLine {
  const gross = Math.round(num(line.quantity) * toPaise(num(line.unitPrice)) + 1e-7);
  const discount = Math.min(toPaise(num(line.discount)), gross);
  const taxable = gross - discount;
  const rate = num(line.taxRate);
  const half = interState ? 0 : Math.round((taxable * rate) / 200 + 1e-7);
  const igst = interState ? Math.round((taxable * rate) / 100 + 1e-7) : 0;
  return { gross: rupees(gross), discount: rupees(discount), taxable: rupees(taxable), cgst: rupees(half), sgst: rupees(half), igst: rupees(igst), total: rupees(taxable + 2 * half + igst) };
}

export function computeTotals(lines: GstLineInput[], interState: boolean): GstTotals {
  const out = lines.map((l) => computeLine(l, interState));
  const sum = (k: keyof GstLine) => out.reduce((acc, l) => acc + toPaise(l[k]), 0);
  const subtotal = sum('gross');
  const discountTotal = sum('discount');
  const cgst = sum('cgst');
  const sgst = sum('sgst');
  const igst = sum('igst');
  const tax = cgst + sgst + igst;
  return {
    lines: out,
    subtotal: rupees(subtotal),
    discountTotal: rupees(discountTotal),
    taxable: rupees(subtotal - discountTotal),
    cgstTotal: rupees(cgst),
    sgstTotal: rupees(sgst),
    igstTotal: rupees(igst),
    taxTotal: rupees(tax),
    total: rupees(subtotal - discountTotal + tax),
  };
}
