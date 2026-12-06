import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { USER_REF_SELECT } from '../../common/mapping/serialize';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Db } from '../../common/prisma/prisma.types';
import { BaseRepository } from '../../common/repository/base.repository';

export const API_KEY_INCLUDE = {
  createdBy: { select: USER_REF_SELECT },
} as const satisfies Prisma.ApiKeyInclude;

export type ApiKeyRow = Prisma.ApiKeyGetPayload<{ include: typeof API_KEY_INCLUDE }>;

export const API_KEY_SORTABLE = ['createdAt', 'name', 'lastUsedAt'] as const satisfies readonly (keyof Prisma.ApiKeyOrderByWithRelationInput)[];

@Injectable()
export class ApiKeysRepository extends BaseRepository<
  ApiKeyRow,
  Prisma.ApiKeyWhereInput,
  Prisma.ApiKeyUncheckedCreateInput,
  Prisma.ApiKeyUncheckedUpdateInput,
  Prisma.ApiKeyOrderByWithRelationInput
> {
  protected readonly entityName = 'ApiKey';
  protected override readonly include = API_KEY_INCLUDE;

  constructor(prisma: PrismaService) {
    super(prisma);
  }

  protected delegate(db: Db) {
    return db.apiKey;
  }

  /** Looked up by hash across every organization (the caller's org is not known until the key resolves). */
  async findByHash(keyHash: string, db: Db = this.prisma) {
    return db.apiKey.findFirst({ where: { keyHash, revokedAt: null, deletedAt: null } });
  }

  async touchLastUsed(id: string, db: Db = this.prisma): Promise<void> {
    await db.apiKey.update({ where: { id }, data: { lastUsedAt: new Date() } });
  }
}
