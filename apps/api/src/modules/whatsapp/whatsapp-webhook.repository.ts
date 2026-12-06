import { Injectable } from '@nestjs/common';
import type { Prisma, WebhookLog, WebhookStatus } from '@prisma/client';
import { Prisma as PrismaNs } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

export const WHATSAPP_PROVIDER = 'whatsapp_cloud' as const;

export interface BeginWebhookInput {
  organizationId: string | null;
  eventId: string;
  eventType: string;
  payload: Prisma.InputJsonValue;
  headers: Prisma.InputJsonValue;
  signatureValid: boolean;
}

/**
 * `webhooks_log` access. Rows are keyed by the unique (provider, eventId) pair, which is what makes
 * webhook handling idempotent. Not tenant-scoped on read because the tenant is only known after routing.
 */
@Injectable()
export class WebhookLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Inserts the log row for a new event. Returns `{ duplicate: true }` when the event was already
   * received (and is not a failed one awaiting a retry), so the caller can no-op.
   */
  async begin(input: BeginWebhookInput): Promise<{ log: WebhookLog; duplicate: boolean }> {
    try {
      const log = await this.prisma.webhookLog.create({
        data: { provider: WHATSAPP_PROVIDER, status: 'processing', attempts: 1, ...input },
      });
      return { log, duplicate: false };
    } catch (e) {
      if (!(e instanceof PrismaNs.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e;
    }
    const existing = await this.prisma.webhookLog.findFirstOrThrow({ where: { provider: WHATSAPP_PROVIDER, eventId: input.eventId } });
    if (existing.status !== 'failed') return { log: existing, duplicate: true };
    // Atomic claim of a failed event: only one concurrent redelivery wins the retry.
    const { count } = await this.prisma.webhookLog.updateMany({
      where: { id: existing.id, status: 'failed' },
      data: { status: 'processing', attempts: { increment: 1 }, error: null, organizationId: input.organizationId ?? existing.organizationId },
    });
    return { log: existing, duplicate: count === 0 };
  }

  async finish(id: string, status: Extract<WebhookStatus, 'processed' | 'failed' | 'ignored'>, error?: string): Promise<void> {
    await this.prisma.webhookLog.update({
      where: { id },
      data: { status, error: error?.slice(0, 1000) ?? null, processedAt: status === 'failed' ? null : new Date() },
    });
  }

  /** Single-tenant fallback for env-configured WhatsApp credentials: the oldest live organization. */
  async defaultOrganizationId(): Promise<string | null> {
    const org = await this.prisma.organization.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true } });
    return org?.id ?? null;
  }

  /** Cross-tenant lookup used only to route delivery receipts (provider message ids are globally unique). */
  async findMessageOrgByWamid(wamid: string): Promise<string | null> {
    const row = await this.prisma.message.findFirst({ where: { providerMessageId: wamid, deletedAt: null }, select: { organizationId: true } });
    return row?.organizationId ?? null;
  }
}
