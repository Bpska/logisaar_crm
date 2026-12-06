import { decimalToString, isoOrNull, toUserRef } from '../../common/mapping/serialize';
import type { InvoiceItemResponseDto, InvoiceResponseDto, PaymentResponseDto } from './dto/invoice-response.dto';
import type { InvoiceRow, PaymentRow } from './invoices.repository';

const str = (v: Parameters<typeof decimalToString>[0]): string => decimalToString(v) ?? '0.00';

export function toInvoiceItemDto(row: InvoiceRow['items'][number]): InvoiceItemResponseDto {
  return {
    id: row.id,
    serviceId: row.serviceId,
    taxId: row.taxId,
    description: row.description,
    hsnSac: row.hsnSac,
    quantity: str(row.quantity),
    unitPrice: str(row.unitPrice),
    discount: str(row.discount),
    taxableAmount: str(row.taxableAmount),
    taxRate: str(row.taxRate),
    cgstAmount: str(row.cgstAmount),
    sgstAmount: str(row.sgstAmount),
    igstAmount: str(row.igstAmount),
    total: str(row.total),
    position: row.position,
  };
}

export function toPaymentDto(row: PaymentRow | InvoiceRow['payments'][number]): PaymentResponseDto {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    clientId: row.clientId,
    amount: str(row.amount),
    tdsAmount: str(row.tdsAmount),
    method: row.method,
    status: row.status,
    reference: row.reference,
    notes: row.notes,
    recordedBy: toUserRef(row.recordedBy),
    paidAt: row.paidAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export function toInvoiceDto(row: InvoiceRow): InvoiceResponseDto {
  return {
    id: row.id,
    organizationId: row.organizationId,
    invoiceNumber: row.invoiceNumber,
    clientId: row.clientId,
    client: row.client,
    projectId: row.projectId,
    recurringInvoiceId: row.recurringInvoiceId,
    status: row.status,
    currency: row.currency,
    issueDate: row.issueDate.toISOString(),
    dueDate: row.dueDate.toISOString(),
    subtotal: str(row.subtotal),
    discountTotal: str(row.discountTotal),
    cgstTotal: str(row.cgstTotal),
    sgstTotal: str(row.sgstTotal),
    igstTotal: str(row.igstTotal),
    taxTotal: str(row.taxTotal),
    roundOff: str(row.roundOff),
    total: str(row.total),
    amountPaid: str(row.amountPaid),
    balanceDue: str(row.balanceDue),
    placeOfSupply: row.placeOfSupply,
    isInterState: row.isInterState,
    supplierGstin: row.supplierGstin,
    billingName: row.billingName,
    billingGstin: row.billingGstin,
    billingStateCode: row.billingStateCode,
    billingAddress: row.billingAddress,
    notes: row.notes,
    terms: row.terms,
    sentAt: isoOrNull(row.sentAt),
    paidAt: isoOrNull(row.paidAt),
    voidedAt: isoOrNull(row.voidedAt),
    razorpayPaymentLinkId: row.razorpayPaymentLinkId,
    razorpayShortUrl: row.razorpayShortUrl,
    items: row.items.map(toInvoiceItemDto),
    payments: row.payments.map(toPaymentDto),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
