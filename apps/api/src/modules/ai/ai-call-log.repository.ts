import { Injectable } from '@nestjs/common';
import type { AiCallLog, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const AI_CALL_LOG_SORTABLE = ['createdAt'] as const satisfies readonly (keyof Prisma.AiCallLogOrderByWithRelationInput)[];

/** `ai_call_logs`: every AiProvider call, regardless of provider. No soft delete (append-only audit trail). */
@Injectable()
export class AiCallLogsRepository extends BaseRepository<
  AiCallLog,
  Prisma.AiCallLogWhereInput,
  Prisma.AiCallLogUncheckedCreateInput,
  Prisma.AiCallLogUncheckedUpdateInput,
  Prisma.AiCallLogOrderByWithRelationInput
> {
  protected readonly entityName = 'AI call log';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.aiCallLog;
  }
}
