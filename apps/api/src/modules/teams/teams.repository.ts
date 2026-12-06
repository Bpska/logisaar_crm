import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const TEAM_INCLUDE = {
  lead: { select: USER_REF_SELECT },
  members: { where: { deletedAt: null, user: { deletedAt: null } }, select: { user: { select: USER_REF_SELECT } } },
} as const satisfies Prisma.TeamInclude;

export type TeamRow = Prisma.TeamGetPayload<{ include: typeof TEAM_INCLUDE }>;
export const TEAM_SORTABLE = ['name', 'createdAt'] as const satisfies readonly (keyof Prisma.TeamOrderByWithRelationInput)[];

@Injectable()
export class TeamsRepository extends BaseRepository<
  TeamRow,
  Prisma.TeamWhereInput,
  Prisma.TeamUncheckedCreateInput,
  Prisma.TeamUncheckedUpdateInput,
  Prisma.TeamOrderByWithRelationInput
> {
  protected readonly entityName = 'Team';
  protected override readonly include = TEAM_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.team;
  }

  /** team_members is a join table: replaced with hard deletes (unique (team_id, user_id)). */
  async replaceMembers(orgId: string, teamId: string, userIds: string[], db: Db): Promise<void> {
    await db.teamMember.deleteMany({ where: { organizationId: orgId, teamId } });
    if (userIds.length) {
      await db.teamMember.createMany({ data: userIds.map((userId) => ({ organizationId: orgId, teamId, userId })) });
    }
  }
}
