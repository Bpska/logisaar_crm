import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';

export interface Tag {
  id: string;
  name: string;
  color: string | null;
  usageCount: number;
}

export const tagKeys = {
  all: ['tags', 'all'] as const,
  byEntity: (entityType: string, entityId: string) => ['tags', 'by-entity', entityType, entityId] as const,
};

/** Every tag in the org, for the "attach existing tag" picker. */
export const useAllTags = () => useQuery({ queryKey: tagKeys.all, queryFn: () => listResource<Tag>('/tags', { pageSize: 100 }) });

export const useEntityTags = (entityType: string, entityId: string | undefined) =>
  useQuery({
    queryKey: tagKeys.byEntity(entityType, entityId ?? ''),
    queryFn: () => api.get<Tag[]>('/tags/by-entity', { entityType, entityId }),
    enabled: !!entityId,
  });

export function useCreateTag() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; color?: string }) => api.post<Tag>('/tags', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: tagKeys.all }),
  });
}

export function useAttachTag(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tagId: string) => api.post(`/tags/${tagId}/attach`, { entityType, entityId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: tagKeys.byEntity(entityType, entityId) }),
  });
}

export function useDetachTag(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tagId: string) => api.post(`/tags/${tagId}/detach`, { entityType, entityId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: tagKeys.byEntity(entityType, entityId) }),
  });
}
