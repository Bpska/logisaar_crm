import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';
import type { FileRecord } from '@/types';

export const fileKeys = { list: (type: string, id: string) => ['files', type, id] as const };

export const useFiles = (entityType: string, entityId: string | undefined) =>
  useQuery({
    queryKey: fileKeys.list(entityType, entityId ?? ''),
    queryFn: () => listResource<FileRecord>('/files', { entityType, entityId, pageSize: 100 }),
    enabled: !!entityId,
  });

export function useUploadFile(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('entityType', entityType);
      fd.append('entityId', entityId);
      return api.upload<FileRecord>('/files', fd);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: fileKeys.list(entityType, entityId) }),
  });
}

export function useDeleteFile(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/files/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: fileKeys.list(entityType, entityId) }),
  });
}
