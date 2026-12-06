import { useQuery } from '@tanstack/react-query';
import type { SearchResponse } from '@logisaar/shared-types';
import { api } from '@/lib/api';

export const SEARCH_MIN_LENGTH = 2;
export const searchKeys = { query: (q: string) => ['search', q] as const };

/**
 * Global search: ONE backend call (`GET /search`) that is tenant-, permission- and
 * record-scoped server side, returning results grouped by entity type.
 */
export function useGlobalSearch(q: string, limit = 5) {
  const term = q.trim();
  return useQuery({
    queryKey: [...searchKeys.query(term), limit],
    enabled: term.length >= SEARCH_MIN_LENGTH,
    staleTime: 15_000,
    queryFn: () => api.get<SearchResponse>('/search', { q: term, limit }),
  });
}
