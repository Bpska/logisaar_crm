import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

// ---------------------------------------------------------------------------
// Sequences (+ their steps, eagerly loaded ordered)
// ---------------------------------------------------------------------------

export const EMAIL_SEQUENCE_INCLUDE = {
  steps: { where: { deletedAt: null }, orderBy: { order: 'asc' } },
} as const satisfies Prisma.EmailSequenceInclude;
export type EmailSequenceRow = Prisma.EmailSequenceGetPayload<{ include: typeof EMAIL_SEQUENCE_INCLUDE }>;
export const EMAIL_SEQUENCE_SORTABLE = ['name', 'createdAt'] as const satisfies readonly (keyof Prisma.EmailSequenceOrderByWithRelationInput)[];
export const EMAIL_SEQUENCE_SEARCH_FIELDS = ['name', 'description'] as const satisfies readonly (keyof Prisma.EmailSequenceWhereInput)[];

@Injectable()
export class EmailSequencesRepository extends BaseRepository<
  EmailSequenceRow,
  Prisma.EmailSequenceWhereInput,
  Prisma.EmailSequenceUncheckedCreateInput,
  Prisma.EmailSequenceUncheckedUpdateInput,
  Prisma.EmailSequenceOrderByWithRelationInput
> {
  protected readonly entityName = 'Email sequence';
  protected override readonly include = EMAIL_SEQUENCE_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.emailSequence;
  }

  /** Replaces every step (soft-deletes the old ones, inserts the new list). Steps are a child collection edited wholesale, like proposal items. */
  async replaceSteps(orgId: string, sequenceId: string, steps: { order: number; delayHours: number; emailTemplateId: string; condition?: Record<string, unknown> }[], db?: Db): Promise<void> {
    const prisma = db ?? this.prisma;
    await prisma.emailSequenceStep.updateMany({ where: { organizationId: orgId, sequenceId }, data: { deletedAt: new Date() } });
    if (steps.length) {
      await prisma.emailSequenceStep.createMany({
        data: steps.map((s) => ({ organizationId: orgId, sequenceId, order: s.order, delayHours: s.delayHours, emailTemplateId: s.emailTemplateId, condition: (s.condition ?? {}) as Prisma.InputJsonObject })),
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Enrollments
// ---------------------------------------------------------------------------

export type EmailSequenceEnrollmentRow = Prisma.EmailSequenceEnrollmentGetPayload<object>;
export const ENROLLMENT_SORTABLE = ['enrolledAt', 'nextSendAt', 'createdAt'] as const satisfies readonly (keyof Prisma.EmailSequenceEnrollmentOrderByWithRelationInput)[];

@Injectable()
export class EmailSequenceEnrollmentsRepository extends BaseRepository<
  EmailSequenceEnrollmentRow,
  Prisma.EmailSequenceEnrollmentWhereInput,
  Prisma.EmailSequenceEnrollmentUncheckedCreateInput,
  Prisma.EmailSequenceEnrollmentUncheckedUpdateInput,
  Prisma.EmailSequenceEnrollmentOrderByWithRelationInput
> {
  protected readonly entityName = 'Email sequence enrollment';

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.emailSequenceEnrollment;
  }

  /** Every active enrollment whose `nextSendAt` is due, across all organizations (processor scan). */
  findDue(now: Date, limit = 100, db?: Db): Promise<EmailSequenceEnrollmentRow[]> {
    const prisma = db ?? this.prisma;
    return prisma.emailSequenceEnrollment.findMany({
      where: { status: 'active', deletedAt: null, nextSendAt: { lte: now } },
      orderBy: { nextSendAt: 'asc' },
      take: limit,
    });
  }
}
