import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PaginatedResponse } from '@logisaar/shared-types';
import { isoOrNull } from '../../common/mapping/serialize';
import { paginate } from '../../common/pagination/pagination';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { RequestUser } from '../../common/types/request-user';
import type { ListWebhooksLogQueryDto, WebhookLogResponseDto } from './dto/webhooks-log.dto';

const SORT: Record<string, Prisma.WebhookLogOrderByWithRelationInput> = {
  createdAt: { createdAt: 'desc' },
  processedAt: { processedAt: 'desc' },
};

/**
 * Read-only admin view over `webhooks_log` (populated by the lead, WhatsApp and Razorpay
 * webhook handlers) for operational visibility — there is nothing to write here.
 */
@Injectable()
export class WebhooksLogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: RequestUser, query: ListWebhooksLogQueryDto): Promise<PaginatedResponse<WebhookLogResponseDto>> {
    const where: Prisma.WebhookLogWhereInput = {
      organizationId: user.organizationId,
      deletedAt: null,
      ...(query.provider ? { provider: query.provider } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const [rows, total] = await Promise.all([
      this.prisma.webhookLog.findMany({
        where,
        orderBy: SORT[query.sort?.replace('-', '') ?? 'createdAt'] ?? { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.webhookLog.count({ where }),
    ]);
    const data = rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      eventId: row.eventId,
      eventType: row.eventType,
      status: row.status,
      attempts: row.attempts,
      signatureValid: row.signatureValid,
      error: row.error,
      processedAt: isoOrNull(row.processedAt),
      createdAt: row.createdAt.toISOString(),
    }));
    return paginate(data, total, { page, pageSize });
  }
}
