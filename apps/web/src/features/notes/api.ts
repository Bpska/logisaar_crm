import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';
import type { UserRef } from '@/types';

export interface Note {
  id: string;
  entityType: string;
  entityId: string;
  body: string;
  bodyJson?: Record<string, unknown> | null;
  isPinned: boolean;
  isClientVisible: boolean;
  author: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

export const noteKeys = {
  list: (entityType: string, entityId: string) => ['notes', entityType, entityId] as const,
};

export const useNotes = (entityType: string, entityId: string | undefined) =>
  useQuery({
    queryKey: noteKeys.list(entityType, entityId ?? ''),
    queryFn: () => listResource<Note>('/notes', { entityType, entityId, pageSize: 100, sort: '-isPinned,-createdAt' }),
    enabled: !!entityId,
  });

export function useCreateNote(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post<Note>('/notes', { entityType, entityId, body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: noteKeys.list(entityType, entityId) }),
  });
}

export function useDeleteNote(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/notes/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: noteKeys.list(entityType, entityId) }),
  });
}
