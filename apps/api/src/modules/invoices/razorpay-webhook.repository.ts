import { Injectable } from '@nestjs/common';
import type { Prisma, WebhookLog, WebhookStatus } from '@prisma/client';
import { Prisma as PrismaNs } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export const RAZORPAY_PROVIDER = 'razorpay' as const;

/** `webhooks_log(provider='razorpay', ...)` — idempotency by (provider, eventId), same shape as the WhatsApp webhook log. */
@Injectable()
export class RazorpayWebhookRepository {
  constructor(private readonly prisma: PrismaService) {}

  async begin(input: { organizationId: string | null; eventId: string; eventType: string; payload: Prisma.InputJsonValue; signatureValid: boolean }): Promise<{ log: WebhookLog; duplicate: boolean }> {
    try {
      const log = await this.prisma.webhookLog.create({ data: { provider: RAZORPAY_PROVIDER, status: 'processing', attempts: 1, ...input } });
      return { log, duplicate: false };
    } catch (e) {
      if (!(e instanceof PrismaNs.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    }
    const existing = await this.prisma.webhookLog.findFirstOrThrow({ where: { provider: RAZORPAY_PROVIDER, eventId: input.eventId } });
    if (existing.status !== 'failed') return { log: existing, duplicate: true };
    const { count } = await this.prisma.webhookLog.updateMany({
      where: { id: existing.id, status: 'failed' },
      data: { status: 'processing', attempts: { increment: 1 }, error: null, organizationId: input.organizationId ?? existing.organizationId },
    });
    return { log: existing, duplicate: count === 0 };
  }

  async finish(id: string, status: Extract<WebhookStatus, 'processed' | 'failed' | 'ignored'>, error?: string): Promise<void> {
    await this.prisma.webhookLog.update({ where: { id }, data: { status, error: error?.slice(0, 1000) ?? null, processedAt: status === 'failed' ? null : new Date() } });
  }

  /** Invoice -> org, by the Razorpay payment link id stamped at payment-link creation time. */
  async organizationByPaymentLinkId(paymentLinkId: string): Promise<string | null> {
    const row = await this.prisma.invoice.findFirst({ where: { razorpayPaymentLinkId: paymentLinkId, deletedAt: null }, select: { organizationId: true } });
    return row?.organizationId ?? null;
  }

  /** Invoice -> org, by the Razorpay order id (set when an order-based checkout is used instead of a payment link). */
  async organizationByOrderId(orderId: string): Promise<string | null> {
    const row = await this.prisma.invoice.findFirst({ where: { razorpayOrderId: orderId, deletedAt: null }, select: { organizationId: true } });
    return row?.organizationId ?? null;
  }

  async invoiceByPaymentLinkId(orgId: string, paymentLinkId: string) {
    return this.prisma.invoice.findFirst({ where: { organizationId: orgId, razorpayPaymentLinkId: paymentLinkId, deletedAt: null } });
  }

  async invoiceByOrderId(orgId: string, orderId: string) {
    return this.prisma.invoice.findFirst({ where: { organizationId: orgId, razorpayOrderId: orderId, deletedAt: null } });
  }
}
