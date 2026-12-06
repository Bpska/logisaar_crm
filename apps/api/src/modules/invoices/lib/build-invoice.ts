import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { computeGst, isInterStateSupply, placeOfSupplyLabel, stateCodeFrom } from './gst';
import type { GstTotals } from './gst';

export interface BuildItemInput {
  description: string;
  hsnSac?: string | null;
  quantity?: string | null;
  unitPrice: string;
  discount?: string | null;
  taxRate?: string | null;
  serviceId?: string | null;
  taxId?: string | null;
}

export interface BuildOrg {
  stateCode: string | null;
  gstin: string | null;
}

export interface BuildClient {
  name: string;
  gstin: string | null;
  stateCode: string | null;
  placeOfSupply: string | null;
  billingAddress: string | null;
}

export interface BuiltInvoiceParts {
  isInterState: boolean;
  placeOfSupply: string | null;
  supplierGstin: string | null;
  billingName: string;
  billingGstin: string | null;
  billingStateCode: string | null;
  billingAddress: string | null;
  totals: GstTotals;
  items: Omit<Prisma.InvoiceItemUncheckedCreateInput, 'organizationId' | 'invoiceId'>[];
}

/** Place-of-supply state code: explicit override, else the client's place of supply, else the client's state. */
export function resolvePlaceOfSupplyCode(client: BuildClient, override?: string | null): string | null {
  return override ?? stateCodeFrom(client.placeOfSupply) ?? client.stateCode ?? null;
}

/** Pure: validates the lines, runs the GST engine and returns the columns to persist (supplier/buyer snapshot included). */
export function buildInvoiceParts(org: BuildOrg, client: BuildClient, items: BuildItemInput[], placeOfSupplyOverride?: string | null): BuiltInvoiceParts {
  const posCode = resolvePlaceOfSupplyCode(client, placeOfSupplyOverride);
  const isInterState = isInterStateSupply(org.stateCode, posCode);
  let totals: GstTotals;
  try {
    totals = computeGst(
      items.map((i) => ({ quantity: i.quantity ?? '1', unitPrice: i.unitPrice, discount: i.discount ?? '0', taxRate: i.taxRate ?? '18' })),
      { isInterState },
    );
  } catch (e) {
    if (e instanceof RangeError) throw new BadRequestException({ message: e.message, details: { field: 'items' } });
    throw e;
  }
  items.forEach((i, idx) => {
    if (new Prisma.Decimal(i.quantity ?? '1').lte(0)) {
      throw new BadRequestException({ message: 'Item quantity must be greater than 0', details: { field: `items.${idx}.quantity` } });
    }
  });
  return {
    isInterState,
    placeOfSupply: placeOfSupplyLabel(posCode),
    supplierGstin: org.gstin,
    billingName: client.name,
    billingGstin: client.gstin,
    billingStateCode: posCode,
    billingAddress: client.billingAddress,
    totals,
    items: items.map((i, idx) => {
      const line = totals.lines[idx]!;
      return {
        serviceId: i.serviceId ?? null,
        taxId: i.taxId ?? null,
        description: i.description,
        hsnSac: i.hsnSac ?? null,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        discount: line.discount,
        taxableAmount: line.taxableAmount,
        taxRate: line.taxRate,
        cgstAmount: line.cgstAmount,
        sgstAmount: line.sgstAmount,
        igstAmount: line.igstAmount,
        total: line.total,
        position: idx,
      };
    }),
  };
}
