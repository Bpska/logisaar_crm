import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import type { Db } from '../prisma/prisma.types';
import { softDeleteData, tenantScope } from './soft-delete';

/** Minimal structural view of a Prisma model delegate (prisma.lead, prisma.client, ...). */
interface ModelDelegate {
  findMany(args: object): Promise<unknown[]>;
  findFirst(args: object): Promise<unknown>;
  count(args: object): Promise<number>;
  create(args: object): Promise<unknown>;
  update(args: object): Promise<unknown>;
}

export interface FindManyArgs<TWhere, TOrderBy> {
  where?: TWhere;
  orderBy?: TOrderBy | TOrderBy[];
  skip?: number;
  take?: number;
}

/**
 * Tenant-safe repository base. EVERY read/write is scoped to
 * `organizationId = :orgId AND deletedAt IS NULL`; create injects organizationId.
 *
 * Type params (use the Prisma-generated types of your model):
 *   TRow     – row shape returned by reads/writes (Prisma.XGetPayload<{ include: typeof X_INCLUDE }>)
 *   TWhere   – Prisma.XWhereInput
 *   TCreate  – Prisma.XUncheckedCreateInput
 *   TUpdate  – Prisma.XUncheckedUpdateInput
 *   TOrderBy – Prisma.XOrderByWithRelationInput
 *
 * Subclass contract: implement `delegate(db)` (return `db.x`), set `entityName`,
 * and optionally `include` (applied to every read and write so TRow is consistent).
 * Every method takes an optional `db` (transaction client from TransactionService.run).
 */
export abstract class BaseRepository<
  TRow,
  TWhere extends object,
  TCreate extends { organizationId: string },
  TUpdate extends object,
  TOrderBy,
> {
  protected abstract readonly entityName: string;
  protected readonly include: object | undefined = undefined;

  protected constructor(protected readonly prisma: PrismaService) {}

  /** Return the model delegate on the given client, e.g. `return db.lead;`. */
  protected abstract delegate(db: Db): unknown;

  protected model(db?: Db): ModelDelegate {
    return this.delegate(db ?? this.prisma) as ModelDelegate;
  }

  protected withInclude<A extends object>(args: A): A {
    return this.include ? { ...args, include: this.include } : args;
  }

  /** `{ AND: [where, { organizationId, deletedAt: null }] }` */
  scope(orgId: string, where?: TWhere): TWhere {
    return tenantScope(orgId, where);
  }

  async findMany(orgId: string, args: FindManyArgs<TWhere, TOrderBy> = {}, db?: Db): Promise<TRow[]> {
    return (await this.model(db).findMany(
      this.withInclude({ ...args, where: this.scope(orgId, args.where) }),
    )) as TRow[];
  }

  count(orgId: string, where?: TWhere, db?: Db): Promise<number> {
    return this.model(db).count({ where: this.scope(orgId, where) });
  }

  /** findMany + count with the same filter (for `paginate()`). */
  async findPage(
    orgId: string,
    args: FindManyArgs<TWhere, TOrderBy>,
    db?: Db,
  ): Promise<{ rows: TRow[]; total: number }> {
    const [rows, total] = await Promise.all([this.findMany(orgId, args, db), this.count(orgId, args.where, db)]);
    return { rows, total };
  }

  async findFirst(orgId: string, where?: TWhere, db?: Db): Promise<TRow | null> {
    return (await this.model(db).findFirst(this.withInclude({ where: this.scope(orgId, where) }))) as TRow | null;
  }

  /**
   * `restrict` is an optional record-level scope (e.g. `leadScope(user)`, "own records only").
   * Rows outside it behave exactly like rows of another tenant: null / 404.
   */
  findOne(orgId: string, id: string, db?: Db, restrict?: TWhere): Promise<TRow | null> {
    const byId = { id } as TWhere;
    return this.findFirst(orgId, restrict ? ({ AND: [byId, restrict] } as TWhere) : byId, db);
  }

  async findOneOrFail(orgId: string, id: string, db?: Db, restrict?: TWhere): Promise<TRow> {
    const row = await this.findOne(orgId, id, db, restrict);
    if (!row) throw this.notFound(id);
    return row;
  }

  async exists(orgId: string, id: string, db?: Db): Promise<boolean> {
    return (await this.count(orgId, { id } as TWhere, db)) > 0;
  }

  async create(orgId: string, data: Omit<TCreate, 'organizationId'>, db?: Db): Promise<TRow> {
    return (await this.model(db).create(
      this.withInclude({ data: { ...data, organizationId: orgId } }),
    )) as TRow;
  }

  /** Atomic scoped update (`where: { id, organizationId, deletedAt: null }`); 404 if out of scope. */
  async update(orgId: string, id: string, data: Omit<TUpdate, 'organizationId'>, db?: Db): Promise<TRow> {
    try {
      return (await this.model(db).update(
        this.withInclude({ where: { id, organizationId: orgId, deletedAt: null }, data }),
      )) as TRow;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw this.notFound(id);
      throw e;
    }
  }

  /** Sets deletedAt; the row disappears from every scoped query. */
  softDelete(orgId: string, id: string, db?: Db): Promise<TRow> {
    return this.update(orgId, id, softDeleteData() as unknown as Omit<TUpdate, 'organizationId'>, db);
  }

  protected notFound(id: string): NotFoundException {
    return new NotFoundException({ message: `${this.entityName} not found`, details: { id } });
  }
}
