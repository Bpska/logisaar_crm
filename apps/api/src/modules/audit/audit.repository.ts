import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const AUDIT_LOG_INCLUDE = {
  actor: { select: USER_REF_SELECT },
} as const satisfies Prisma.AuditLogInclude;

export type AuditLogRow = Prisma.AuditLogGetPayload<{ include: typeof AUDIT_LOG_INCLUDE }>;

export const AUDIT_LOG_SORTABLE = ['createdAt', 'action', 'entityType'] as const satisfies readonly (keyof Prisma.AuditLogOrderByWithRelationInput)[];
export const AUDIT_LOG_SEARCH_FIELDS = ['action'] as const satisfies readonly (keyof Prisma.AuditLogWhereInput)[];

/** Read-only view over audit_logs (writes go through the global AuditService). */
@Injectable()
export class AuditLogsRepository extends BaseRepository<
  AuditLogRow,
  Prisma.AuditLogWhereInput,
  Prisma.AuditLogUncheckedCreateInput,
  Prisma.AuditLogUncheckedUpdateInput,
  Prisma.AuditLogOrderByWithRelationInput
> {
  protected readonly entityName = 'Audit log';
  protected override readonly include = AUDIT_LOG_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.auditLog;
  }
}
