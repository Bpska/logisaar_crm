import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionService } from '../../common/prisma/transaction.service';
import { InvoicesService } from './invoices.service';
import { parseRazorpayEvent, verifyRazorpaySignature } from './lib/razorpay-webhook';
import { RazorpayWebhookRepository } from './razorpay-webhook.repository';
import { RazorpayService } from './razorpay.service';

export interface RazorpayWebhookOutcome {
  received: boolean;
  result: 'processed' | 'ignored' | 'duplicate' | 'failed';
}

const PAID_EVENTS = new Set(['payment_link.paid', 'payment.captured']);

/**
 * Razorpay webhook: verifies `X-Razorpay-Signature` (HMAC-SHA256 of the raw body against
 * RAZORPAY_WEBHOOK_SECRET), then applies `payment_link.paid` / `payment.captured` idempotently
 * (webhooks_log keyed by (provider='razorpay', eventId)).
 */
@Injectable()
export class RazorpayWebhookService {
  private readonly logger = new Logger(RazorpayWebhookService.name);

  constructor(
    private readonly logs: RazorpayWebhookRepository,
    private readonly invoices: InvoicesService,
    private readonly razorpay: RazorpayService,
    private readonly tx: TransactionService,
  ) {}

  async handle(rawBody: Buffer | string | undefined, signature: string | undefined, payload: unknown, eventIdHeader: string | null): Promise<RazorpayWebhookOutcome> {
    if (!verifyRazorpaySignature(rawBody, signature, this.razorpay.webhookSecret())) {
      throw new UnauthorizedException({ message: 'Invalid webhook signature' });
    }
    const event = parseRazorpayEvent(payload, eventIdHeader);
    if (!event) return { received: true, result: 'ignored' };

    const orgId = event.paymentLinkId
      ? await this.logs.organizationByPaymentLinkId(event.paymentLinkId)
      : event.orderId
        ? await this.logs.organizationByOrderId(event.orderId)
        : null;

    const { log, duplicate } = await this.logs.begin({
      organizationId: orgId,
      eventId: event.eventId,
      eventType: event.event,
      payload: event.raw as Prisma.InputJsonValue,
      signatureValid: true,
    });
    if (duplicate) return { received: true, result: 'duplicate' };

    try {
      const result = orgId ? await this.process(orgId, event) : 'ignored';
      await this.logs.finish(log.id, result);
      return { received: true, result };
    } catch (e) {
      const message = (e as Error).message;
      this.logger.error(`Razorpay webhook event ${event.eventId} failed: ${message}`);
      await this.logs.finish(log.id, 'failed', message).catch(() => undefined);
      return { received: true, result: 'failed' };
    }
  }

  private async process(orgId: string, event: ReturnType<typeof parseRazorpayEvent> & object): Promise<'processed' | 'ignored'> {
    if (!PAID_EVENTS.has(event.event) || event.amount === null) return 'ignored';
    const invoice = event.paymentLinkId
      ? await this.logs.invoiceByPaymentLinkId(orgId, event.paymentLinkId)
      : event.orderId
        ? await this.logs.invoiceByOrderId(orgId, event.orderId)
        : null;
    if (!invoice || !event.paymentId) return 'ignored';
    const { recorded } = await this.tx.run((db) =>
      this.invoices.recordProviderPayment(orgId, invoice.id, { amount: event.amount!.toFixed(2), method: 'razorpay', providerPaymentId: event.paymentId!, paidAt: new Date() }, db),
    );
    return recorded ? 'processed' : 'ignored';
  }
}
