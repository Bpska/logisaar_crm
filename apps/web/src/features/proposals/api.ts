import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProposalAcceptResult, PublicProposal, ServicePackageDto } from '@logisaar/shared-types';
import { API_URL, api, normalizeError, request } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import { useAuthStore } from '@/stores/auth';
import type { Proposal, ProposalView } from './types';

export const proposalKeys = {
  all: ['proposals'] as const,
  list: (p?: ListParams) => ['proposals', 'list', p] as const,
  detail: (id: string) => ['proposals', 'detail', id] as const,
  views: (id: string) => ['proposals', 'views', id] as const,
  public: (token: string) => ['public-proposal', token] as const,
};

export const useProposals = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: proposalKeys.list(params), queryFn: () => listResource<Proposal>('/proposals', params), placeholderData: keepPreviousData, enabled });

export const useProposal = (id: string | undefined) =>
  useQuery({ queryKey: proposalKeys.detail(id ?? ''), queryFn: () => api.get<Proposal>(`/proposals/${id}`), enabled: !!id });

export const useProposalViews = (id: string | undefined, enabled = true) =>
  useQuery({ queryKey: proposalKeys.views(id ?? ''), queryFn: () => api.get<ProposalView[]>(`/proposals/${id}/views`), enabled: !!id && enabled });

export const useServicePackages = () =>
  useQuery({ queryKey: ['service-packages', 'active'], queryFn: () => listResource<ServicePackageDto>('/service-packages', { isActive: true, pageSize: 100 }), staleTime: 60_000 });

/** Supplier GST state, for the builder's intra/inter-state preview (needs settings:read; falls back to intra-state). */
export const useOrgStateCode = () =>
  useQuery({
    queryKey: ['settings', 'organization', 'stateCode'],
    queryFn: () => api.get<{ stateCode?: string | null }>('/settings/organization').then((o) => o.stateCode ?? null),
    retry: false,
    staleTime: 10 * 60_000,
  });

export interface ProposalItemPayload {
  servicePackageId?: string | null;
  serviceId?: string | null;
  description: string;
  billingType?: string;
  quantity: number;
  unit?: string | null;
  hsnSac?: string | null;
  unitPrice: string;
  discount?: string;
  taxRate: number;
}

export interface ProposalPayload {
  title: string;
  dealId?: string | null;
  clientId?: string | null;
  validUntil?: string | null;
  placeOfSupply?: string | null;
  introduction?: string | null;
  terms?: string | null;
  notes?: string | null;
  items: ProposalItemPayload[];
}

export function useSaveProposal(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ProposalPayload) => (id ? api.patch<Proposal>(`/proposals/${id}`, body) : api.post<Proposal>('/proposals', body)),
    onSuccess: (p) => {
      qc.setQueryData(proposalKeys.detail(p.id), p);
      qc.invalidateQueries({ queryKey: proposalKeys.all });
    },
  });
}

export function useSendProposal(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Proposal>(`/proposals/${id}/send`),
    onSuccess: (p) => {
      qc.setQueryData(proposalKeys.detail(p.id), p);
      qc.invalidateQueries({ queryKey: proposalKeys.all });
    },
  });
}

export function useProposalStatus(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: string) => api.patch<Proposal>(`/proposals/${id}/status`, { status }),
    onSuccess: (p) => {
      qc.setQueryData(proposalKeys.detail(p.id), p);
      qc.invalidateQueries({ queryKey: proposalKeys.all });
    },
  });
}

/** Fetches the PDF with the session token and opens it in a new tab (or saves it). */
export async function downloadProposalPdf(id: string, filename: string): Promise<void> {
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`${API_URL}/proposals/${id}/pdf`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw normalizeError(res.status, await res.json().catch(() => null));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ----- Public share link (no auth) ---------------------------------------------------

export const publicProposalPdfUrl = (token: string) => `${API_URL}/public/proposals/${encodeURIComponent(token)}/pdf`;

export const usePublicProposal = (token: string | undefined) =>
  useQuery({
    queryKey: proposalKeys.public(token ?? ''),
    queryFn: () => request<PublicProposal>('GET', `/public/proposals/${encodeURIComponent(token ?? '')}`, { skipAuth: true }),
    enabled: !!token,
    retry: false,
    refetchOnWindowFocus: false,
  });

export function useAcceptProposal(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string }) => api.post<ProposalAcceptResult>(`/public/proposals/${encodeURIComponent(token)}/accept`, body, { skipAuth: true }),
    onSuccess: (r) => qc.setQueryData(proposalKeys.public(token), r.proposal),
  });
}

export function useRejectProposal(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { reason?: string }) => api.post<PublicProposal>(`/public/proposals/${encodeURIComponent(token)}/reject`, body, { skipAuth: true }),
    onSuccess: (p) => qc.setQueryData(proposalKeys.public(token), p),
  });
}
