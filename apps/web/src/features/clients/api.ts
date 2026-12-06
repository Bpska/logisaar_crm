import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClientBulkAction } from '@logisaar/shared-types';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { UserRef } from '@/types';
import type { Client, ClientOverview, OnboardingChecklist, Contact } from '@/types';

export const clientKeys = {
  all: ['clients'] as const,
  list: (p?: ListParams) => ['clients', 'list', p] as const,
  detail: (id: string) => ['clients', 'detail', id] as const,
  overview: (id: string) => ['clients', 'overview', id] as const,
  activity: (id: string, p?: ListParams) => ['clients', 'activity', id, p] as const,
  checklist: (id: string) => ['onboarding', 'checklist', id] as const,
  contacts: (id: string) => ['contacts', id] as const,
};

export interface ActivityLogEntry {
  id: string;
  actor: UserRef | null;
  action: string;
  description: string | null;
  createdAt: string;
}

export const useClients = (params: ListParams) =>
  useQuery({ queryKey: clientKeys.list(params), queryFn: () => listResource<Client>('/clients', params), placeholderData: keepPreviousData });

export const useClient = (id: string | undefined) =>
  useQuery({ queryKey: clientKeys.detail(id ?? ''), queryFn: () => api.get<Client>(`/clients/${id}`), enabled: !!id });

export const useClientOverview = (id: string | undefined) =>
  useQuery({ queryKey: clientKeys.overview(id ?? ''), queryFn: () => api.get<ClientOverview>(`/clients/${id}/overview`), enabled: !!id });

export const useClientActivity = (id: string | undefined, params: ListParams = {}) =>
  useQuery({
    queryKey: clientKeys.activity(id ?? '', params),
    queryFn: () => listResource<ActivityLogEntry>(`/clients/${id}/activity`, params),
    enabled: !!id,
    placeholderData: keepPreviousData,
  });

export interface BulkClientActionResult {
  requested: number;
  succeeded: number;
  failed: { id: string; error: string }[];
}

export function useBulkClientAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { ids: string[]; action: ClientBulkAction; payload?: { accountManagerId?: string; tagId?: string } }) =>
      api.post<BulkClientActionResult>('/clients/bulk', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: clientKeys.all }),
  });
}

export function useMergeClient(targetId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sourceClientId: string) => api.post(`/clients/${targetId}/merge`, { sourceClientId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: clientKeys.all }),
  });
}

export function useRecalculateHealth(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ clientId: string; healthScore: number }>(`/clients/${id}/recalculate-health`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: clientKeys.detail(id) });
      qc.invalidateQueries({ queryKey: clientKeys.overview(id) });
    },
  });
}

export function useSaveClient(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<Client>) => (id ? api.patch<Client>(`/clients/${id}`, input) : api.post<Client>('/clients', input)),
    onSuccess: () => qc.invalidateQueries({ queryKey: clientKeys.all }),
  });
}

export const useClientContacts = (clientId: string | undefined) =>
  useQuery({
    queryKey: clientKeys.contacts(clientId ?? ''),
    queryFn: () => listResource<Contact>('/contacts', { clientId, pageSize: 100 }),
    enabled: !!clientId,
  });

export const useChecklist = (clientId: string | undefined) =>
  useQuery({
    queryKey: clientKeys.checklist(clientId ?? ''),
    queryFn: () => api.get<OnboardingChecklist>(`/onboarding/checklists/${clientId}`),
    enabled: !!clientId,
  });

export interface OnboardingPublicLink {
  id: string;
  token: string;
  url: string;
  expiresAt: string;
  usedAt: string | null;
}

export function useCreateOnboardingPublicLink(clientId: string) {
  return useMutation({
    mutationFn: () => api.post<OnboardingPublicLink>(`/onboarding/checklists/${clientId}/public-link`, {}),
  });
}

export function useToggleOnboardingItem(clientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'pending' | 'completed' }) => api.patch(`/onboarding/items/${id}`, { status }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: clientKeys.checklist(clientId) });
      const prev = qc.getQueryData<OnboardingChecklist>(clientKeys.checklist(clientId));
      if (prev) {
        qc.setQueryData<OnboardingChecklist>(clientKeys.checklist(clientId), {
          ...prev,
          items: prev.items.map((i) => (i.id === id ? { ...i, status } : i)),
        });
      }
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(clientKeys.checklist(clientId), ctx.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: clientKeys.checklist(clientId) });
      qc.invalidateQueries({ queryKey: clientKeys.overview(clientId) });
    },
  });
}
