import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';

export interface SavedFilter {
  id: string;
  resource: string;
  name: string;
  query: Record<string, unknown>;
}

export const savedFilterKeys = {
  list: (resource: string) => ['saved-filters', resource] as const,
};

export const useSavedFilters = (resource: string) =>
  useQuery({ queryKey: savedFilterKeys.list(resource), queryFn: () => listResource<SavedFilter>('/saved-filters', { resource, pageSize: 50 }) });

export function useSaveFilter(resource: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; query: Record<string, unknown> }) => api.post<SavedFilter>('/saved-filters', { resource, ...input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedFilterKeys.list(resource) }),
  });
}

export function useDeleteSavedFilter(resource: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/saved-filters/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: savedFilterKeys.list(resource) }),
  });
}
