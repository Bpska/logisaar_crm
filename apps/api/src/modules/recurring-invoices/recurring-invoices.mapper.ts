import { decimalToString, isoOrNull } from '../../common/mapping/serialize';
import type { RecurringInvoiceResponseDto } from './dto/recurring-invoice.dto';
import type { RecurringInvoiceRow } from './recurring-invoices.repository';

const str = (v: Parameters<typeof decimalToString>[0]): string => decimalToString(v) ?? '0.00';

export function toRecurringInvoiceDto(row: RecurringInvoiceRow): RecurringInvoiceResponseDto {
  return {
    id: row.id,
    clientId: row.clientId,
    client: row.client,
    title: row.title,
    frequency: row.frequency,
    intervalCount: row.intervalCount,
    startDate: row.startDate.toISOString(),
    endDate: isoOrNull(row.endDate),
    nextRunAt: row.nextRunAt.toISOString(),
    lastRunAt: isoOrNull(row.lastRunAt),
    dueInDays: row.dueInDays,
    status: row.status,
    placeOfSupply: row.placeOfSupply,
    isInterState: row.isInterState,
    autoSend: row.autoSend,
    subtotal: str(row.subtotal),
    taxTotal: str(row.taxTotal),
    total: str(row.total),
    notes: row.notes,
    items: row.items.map((i) => ({
      id: i.id,
      serviceId: i.serviceId,
      description: i.description,
      hsnSac: i.hsnSac,
      quantity: str(i.quantity),
      unitPrice: str(i.unitPrice),
      taxRate: str(i.taxRate),
      position: i.position,
    })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
