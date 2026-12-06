import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginatedResponse, PipelineSummary } from '@logisaar/shared-types';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';
import type { Pipeline } from '@/types';
import type { KanbanDeal } from './types';

export const dealKeys = {
  all: ['deals'] as const,
  board: (pipelineId?: string) => ['deals', 'board', pipelineId] as const,
  detail: (id: string) => ['deals', 'detail', id] as const,
  summary: (pipelineId?: string) => ['deals', 'summary', pipelineId] as const,
};

export const usePipelines = () =>
  useQuery({ queryKey: ['pipelines'], queryFn: () => listResource<Pipeline>('/pipelines', { pageSize: 50 }), staleTime: 5 * 60_000 });

export const useDeals = (pipelineId?: string) =>
  useQuery({
    queryKey: dealKeys.board(pipelineId),
    queryFn: () => listResource<KanbanDeal>('/deals', { pipelineId, pageSize: 100, sort: 'position' }),
    enabled: !!pipelineId,
  });

export const useDeal = (id: string | undefined) =>
  useQuery({ queryKey: dealKeys.detail(id ?? ''), queryFn: () => api.get<KanbanDeal>(`/deals/${id}`), enabled: !!id });

export const usePipelineSummary = (pipelineId?: string) =>
  useQuery({ queryKey: dealKeys.summary(pipelineId), queryFn: () => api.get<PipelineSummary>('/deals/pipeline-summary', { pipelineId }), enabled: !!pipelineId });

/** Kanban move (stage + float position) with an optimistic board update. */
export function useMoveDeal(pipelineId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, stageId, position }: { id: string; stageId: string; position?: number }) => api.patch<KanbanDeal>(`/deals/${id}/move`, { stageId, position }),
    onMutate: async ({ id, stageId, position }) => {
      const key = dealKeys.board(pipelineId);
      await qc.cancelQueries({ queryKey: key });
      const snapshot = qc.getQueryData<PaginatedResponse<KanbanDeal>>(key);
      if (snapshot) {
        qc.setQueryData<PaginatedResponse<KanbanDeal>>(key, {
          ...snapshot,
          data: snapshot.data.map((d) => (d.id === id ? { ...d, stageId, position: position ?? d.position, weightedValueInr: undefined } : d)),
        });
      }
      return { snapshot, key };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.snapshot) qc.setQueryData(ctx.key, ctx.snapshot);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: dealKeys.all }),
  });
}
