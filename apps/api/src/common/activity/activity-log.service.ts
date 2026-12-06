import { Injectable } from '@nestjs/common';
import type { EntityType, Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../mapping/serialize';
import { PrismaService } from '../prisma/prisma.service';
import type { Db } from '../prisma/prisma.types';
import type { RequestUser } from '../types/request-user';

export interface ActivityEntry {
  actor: Pick<RequestUser, 'id' | 'organizationId'> | null;
  organizationId: string;
  entityType: EntityType;
  entityId: string;
  /** Dotted verb, e.g. `lead.status_changed`, `lead.converted`. */
  action: string;
  description?: string;
  metadata?: Prisma.InputJsonObject;
}

/**
 * Human-facing timeline (activity_logs), unlike AuditService which is the
 * compliance trail. Use for events users should see in a record's feed.
 */
@Injectable()
export class ActivityLogService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: ActivityEntry, db?: Db): Promise<void> {
    await (db ?? this.prisma).activityLog.create({
      data: {
        organizationId: entry.organizationId,
        actorId: entry.actor?.id ?? null,
        entityType: entry.entityType,
        entityId: entry.entityId,
        action: entry.action,
        description: entry.description,
        metadata: entry.metadata ?? {},
      },
    });
  }

  /** Paginated timeline for one record, newest first. */
  async list(
    orgId: string,
    entityType: EntityType,
    entityId: string,
    { page, pageSize }: { page: number; pageSize: number },
  ): Promise<{ rows: ActivityLogRow[]; total: number }> {
    const where: Prisma.ActivityLogWhereInput = { organizationId: orgId, deletedAt: null, entityType, entityId };
    const [rows, total] = await Promise.all([
      this.prisma.activityLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { actor: { select: USER_REF_SELECT } },
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return { rows, total };
  }
}

export type ActivityLogRow = Prisma.ActivityLogGetPayload<{ include: { actor: { select: typeof USER_REF_SELECT } } }>;
