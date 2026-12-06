import { ApiProperty } from '@nestjs/swagger';
import { INVOICE_STATUSES } from '@logisaar/shared-types';
import type { InvoiceStatus } from '@logisaar/shared-types';
import { PAYMENT_METHODS } from './payment-methods';

class InvoiceClientRefDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty({ nullable: true, type: String }) gstin: string | null;
}

class RecordedByDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() name: string;
  @ApiProperty() firstName: string;
  @ApiProperty() lastName: string;
  @ApiProperty() email: string;
}

export class InvoiceItemResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) serviceId: string | null;
  @ApiProperty({ nullable: true, type: String }) taxId: string | null;
  @ApiProperty() description: string;
  @ApiProperty({ nullable: true, type: String }) hsnSac: string | null;
  @ApiProperty({ example: '1.00' }) quantity: string;
  @ApiProperty() unitPrice: string;
  @ApiProperty() discount: string;
  @ApiProperty() taxableAmount: string;
  @ApiProperty({ example: '18.00' }) taxRate: string;
  @ApiProperty() cgstAmount: string;
  @ApiProperty() sgstAmount: string;
  @ApiProperty() igstAmount: string;
  @ApiProperty() total: string;
  @ApiProperty() position: number;
}

export class PaymentResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) invoiceId: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty() amount: string;
  @ApiProperty() tdsAmount: string;
  @ApiProperty({ enum: PAYMENT_METHODS }) method: string;
  @ApiProperty() status: string;
  @ApiProperty({ nullable: true, type: String }) reference: string | null;
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ type: RecordedByDto, nullable: true }) recordedBy: RecordedByDto | null;
  @ApiProperty({ format: 'date-time' }) paidAt: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class InvoiceResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) organizationId: string;
  @ApiProperty({ example: 'LT/2026-27/0001' }) invoiceNumber: string;
  @ApiProperty({ format: 'uuid' }) clientId: string;
  @ApiProperty({ type: InvoiceClientRefDto }) client: InvoiceClientRefDto;
  @ApiProperty({ nullable: true, type: String }) projectId: string | null;
  @ApiProperty({ nullable: true, type: String }) recurringInvoiceId: string | null;
  @ApiProperty({ enum: INVOICE_STATUSES }) status: InvoiceStatus;
  @ApiProperty() currency: string;
  @ApiProperty({ format: 'date-time' }) issueDate: string;
  @ApiProperty({ format: 'date-time' }) dueDate: string;
  @ApiProperty() subtotal: string;
  @ApiProperty() discountTotal: string;
  @ApiProperty() cgstTotal: string;
  @ApiProperty() sgstTotal: string;
  @ApiProperty() igstTotal: string;
  @ApiProperty() taxTotal: string;
  @ApiProperty() roundOff: string;
  @ApiProperty() total: string;
  @ApiProperty({ description: 'Cash + TDS settled so far' }) amountPaid: string;
  @ApiProperty() balanceDue: string;
  @ApiProperty({ nullable: true, type: String, example: '21-Odisha' }) placeOfSupply: string | null;
  @ApiProperty() isInterState: boolean;
  @ApiProperty({ nullable: true, type: String }) supplierGstin: string | null;
  @ApiProperty({ nullable: true, type: String }) billingName: string | null;
  @ApiProperty({ nullable: true, type: String }) billingGstin: string | null;
  @ApiProperty({ nullable: true, type: String }) billingStateCode: string | null;
  @ApiProperty({ nullable: true, type: String }) billingAddress: string | null;
  @ApiProperty({ nullable: true, type: String }) notes: string | null;
  @ApiProperty({ nullable: true, type: String }) terms: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) sentAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) paidAt: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) voidedAt: string | null;
  @ApiProperty({ nullable: true, type: String }) razorpayPaymentLinkId: string | null;
  @ApiProperty({ nullable: true, type: String }) razorpayShortUrl: string | null;
  @ApiProperty({ type: [InvoiceItemResponseDto] }) items: InvoiceItemResponseDto[];
  @ApiProperty({ type: [PaymentResponseDto] }) payments: PaymentResponseDto[];
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
}

export class PaymentLinkResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() shortUrl: string;
}
