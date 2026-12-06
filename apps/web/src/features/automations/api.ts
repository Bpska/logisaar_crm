import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { ActionTypeCatalogueEntry, Automation, AutomationRun, TriggerCatalogueEntry } from '@/types';

export const automationKeys = {
  all: ['automations'] as const,
  list: (params: ListParams) => ['automations', 'list', params] as const,
  detail: (id: string) => ['automations', 'detail', id] as const,
  runs: (id: string, params: ListParams) => ['automations', id, 'runs', params] as const,
};

export const useAutomations = (params: ListParams = { pageSize: 50 }) => useQuery({ queryKey: automationKeys.list(params), queryFn: () => listResource<Automation>('/automations', params) });

export const useAutomation = (id?: string) =>
  useQuery({ queryKey: automationKeys.detail(id ?? ''), queryFn: () => api.get<Automation>(`/automations/${id}`), enabled: !!id });

export const useAutomationRuns = (id?: string, params: ListParams = { pageSize: 20, sort: '-createdAt' }) =>
  useQuery({ queryKey: automationKeys.runs(id ?? '', params), queryFn: () => listResource<AutomationRun>(`/automations/${id}/runs`, params), enabled: !!id });

export const useTriggerCatalogue = () => useQuery({ queryKey: ['automations', 'triggers'], queryFn: () => api.get<TriggerCatalogueEntry[]>('/automations/triggers'), staleTime: Infinity });

export const useActionTypeCatalogue = () =>
  useQuery({ queryKey: ['automations', 'action-types'], queryFn: () => api.get<ActionTypeCatalogueEntry[]>('/automations/action-types'), staleTime: Infinity });

export interface AutomationInput {
  name: string;
  description?: string;
  trigger: string;
  conditions?: Record<string, unknown>;
  actions: { type: string; params?: Record<string, unknown> }[];
  isActive?: boolean;
}

function invalidateList(qc: ReturnType<typeof useQueryClient>) {
  return qc.invalidateQueries({ queryKey: automationKeys.all });
}

export function useCreateAutomation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (dto: AutomationInput) => api.post<Automation>('/automations', dto), onSuccess: () => invalidateList(qc) });
}

export function useUpdateAutomation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: Partial<AutomationInput> }) => api.patch<Automation>(`/automations/${id}`, dto),
    onSuccess: (_data, vars) => {
      void invalidateList(qc);
      qc.invalidateQueries({ queryKey: automationKeys.detail(vars.id) });
    },
  });
}

export function useDeleteAutomation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api.delete(`/automations/${id}`), onSuccess: () => invalidateList(qc) });
}
