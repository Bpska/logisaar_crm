import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useDebounce<T>(value: T, delay = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/**
 * Table state (page, sort, search, filters) persisted in the URL query string so views are linkable.
 */
export function useTableState(filterKeys: string[] = [], defaults: { sort?: string; pageSize?: number } = {}) {
  const [sp, setSp] = useSearchParams();
  const page = Number(sp.get('page') ?? 1) || 1;
  const pageSize = Number(sp.get('pageSize') ?? defaults.pageSize ?? 20) || 20;
  const sort = sp.get('sort') ?? defaults.sort ?? '-createdAt';
  const q = sp.get('q') ?? '';
  const filterSig = filterKeys.map((k) => sp.get(k) ?? '').join('|');

  const filters = useMemo(() => {
    const out: Record<string, string> = {};
    for (const k of filterKeys) {
      const v = sp.get(k);
      if (v) out[k] = v;
    }
    return out;
  }, [filterSig]);

  const update = useCallback(
    (patch: Record<string, string | number | null | undefined>, resetPage = true) => {
      setSp(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v === null || v === undefined || v === '') next.delete(k);
            else next.set(k, String(v));
          }
          if (resetPage && !('page' in patch)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setSp],
  );

  const toggleSort = useCallback(
    (field: string) => {
      update({ sort: sort === field ? `-${field}` : field }, false);
    },
    [sort, update],
  );

  return {
    page,
    pageSize,
    sort,
    q,
    filters,
    params: { page, pageSize, sort, q: q || undefined, ...filters },
    setPage: (p: number) => update({ page: p }, false),
    setSearch: (v: string) => update({ q: v }),
    setFilter: (k: string, v: string | null) => update({ [k]: v === 'all' ? null : v }),
    toggleSort,
    clear: () => setSp({}, { replace: true }),
  };
}
