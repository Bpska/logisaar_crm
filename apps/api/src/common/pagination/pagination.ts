import { BadRequestException } from '@nestjs/common';
import type { PaginatedResponse } from '@logisaar/shared-types';
import type { ListQueryDto } from './list-query.dto';

export type SortOrder = 'asc' | 'desc';

/** `{ createdAt: 'desc' }`-style entries, typed to the allowed fields. */
export type OrderByEntry<F extends string> = { [K in F]?: SortOrder };

export interface ListArgs<F extends string> {
  skip: number;
  take: number;
  orderBy: OrderByEntry<F | 'id'>[];
}

export interface ListOptions<F extends string> {
  /** Allow-list of sortable fields (scalar Prisma fields only). */
  sortable: readonly F[];
  /** Used when `sort` is absent, e.g. `-createdAt`. */
  defaultSort: string;
}

/** Parses and validates `sort` against the allow-list. Unknown fields -> 400. */
export function parseSort<F extends string>(sort: string, sortable: readonly F[]): OrderByEntry<F | 'id'>[] {
  const entries = sort
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const invalid: string[] = [];
  const orderBy: OrderByEntry<F | 'id'>[] = [];
  for (const raw of entries) {
    const desc = raw.startsWith('-');
    const field = (desc ? raw.slice(1) : raw) as F;
    if (!sortable.includes(field)) {
      invalid.push(field);
      continue;
    }
    orderBy.push({ [field]: desc ? 'desc' : 'asc' } as OrderByEntry<F | 'id'>);
  }
  if (invalid.length > 0) {
    throw new BadRequestException({
      message: `Cannot sort by: ${invalid.join(', ')}`,
      details: { invalid, allowed: sortable },
    });
  }
  // Stable pagination: always tie-break on id.
  orderBy.push({ id: 'asc' } as OrderByEntry<F | 'id'>);
  return orderBy;
}

/** ListQueryDto -> `{ skip, take, orderBy }` for a Prisma findMany. */
export function buildListArgs<F extends string>(query: ListQueryDto, options: ListOptions<F>): ListArgs<F> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  return {
    skip: (page - 1) * pageSize,
    take: pageSize,
    orderBy: parseSort(query.sort ?? options.defaultSort, options.sortable),
  };
}

/** Wraps mapped rows into the SPEC list envelope `{ data, meta }`. */
export function paginate<T>(data: T[], total: number, query: Pick<ListQueryDto, 'page' | 'pageSize'>): PaginatedResponse<T> {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? 20;
  return { data, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}

/**
 * `q` -> case-insensitive `contains` (ILIKE '%q%') OR-ed across fields; the
 * pg_trgm GIN indexes from the search_indexes migration serve these queries.
 */
export function buildSearchWhere<F extends string>(
  q: string | undefined,
  fields: readonly F[],
): { OR: { [K in F]?: { contains: string; mode: 'insensitive' } }[] } | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return {
    OR: fields.map((f) => ({ [f]: { contains: term, mode: 'insensitive' } }) as { [K in F]?: { contains: string; mode: 'insensitive' } }),
  };
}

/** Builds a Prisma range filter from optional bounds, or undefined when both are absent. */
export function range<T>(gte?: T, lte?: T): { gte?: T; lte?: T } | undefined {
  if (gte === undefined && lte === undefined) return undefined;
  return { ...(gte !== undefined ? { gte } : {}), ...(lte !== undefined ? { lte } : {}) };
}
