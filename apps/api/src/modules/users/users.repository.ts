import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const USER_INCLUDE = {
  role: { select: { id: true, name: true, isSystem: true } },
} as const satisfies Prisma.UserInclude;

export type UserRow = Prisma.UserGetPayload<{ include: typeof USER_INCLUDE }>;

export const USER_SORTABLE = ['createdAt', 'name', 'email', 'lastLoginAt', 'status'] as const satisfies readonly (keyof Prisma.UserOrderByWithRelationInput)[];
export const USER_SEARCH_FIELDS = ['name', 'email', 'phone'] as const satisfies readonly (keyof Prisma.UserWhereInput)[];

@Injectable()
export class UsersRepository extends BaseRepository<
  UserRow,
  Prisma.UserWhereInput,
  Prisma.UserUncheckedCreateInput,
  Prisma.UserUncheckedUpdateInput,
  Prisma.UserOrderByWithRelationInput
> {
  protected readonly entityName = 'User';
  protected override readonly include = USER_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.user;
  }

  /** True when `userId` is an active staff (non-portal) user of the org — for owner/assignee fields. */
  async isAssignableStaff(orgId: string, userId: string, db?: Db): Promise<boolean> {
    return (await this.count(orgId, { id: userId, isPortalUser: false, status: 'active' }, db)) > 0;
  }
}
