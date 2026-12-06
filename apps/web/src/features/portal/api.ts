import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';
import type { Client, FileRecord, Invoice, PortalApproval, PortalBranding, Project, SeoReport } from '@/types';

interface PortalMe {
  client?: Client;
  name?: string;
  organization?: { name: string; logoUrl: string | null; primaryColor: string; portalWelcomeMessage: string | null };
}

export const usePortalMe = () => useQuery({ queryKey: ['portal', 'me'], queryFn: () => api.get<PortalMe>('/portal/me') });

/** Public, pre-auth: lets the portal login page theme itself. `organizationSlug` is optional on a single-tenant deployment. */
export const usePortalBranding = (organizationSlug?: string) =>
  useQuery({
    queryKey: ['portal', 'branding', organizationSlug ?? null],
    queryFn: () => api.get<PortalBranding>('/portal/branding', organizationSlug ? { organizationSlug } : undefined),
    enabled: !!organizationSlug,
    retry: false,
  });

export const usePortalSeoReports = () =>
  useQuery({ queryKey: ['portal', 'seo-reports'], queryFn: () => listResource<SeoReport>('/portal/seo-reports', { pageSize: 100 }) });
export const usePortalProjects = () =>
  useQuery({ queryKey: ['portal', 'projects'], queryFn: () => listResource<Project>('/portal/projects', { pageSize: 100 }) });
export const usePortalInvoices = () =>
  useQuery({ queryKey: ['portal', 'invoices'], queryFn: () => listResource<Invoice>('/portal/invoices', { pageSize: 100 }) });
export const usePortalFiles = () =>
  useQuery({ queryKey: ['portal', 'files'], queryFn: () => listResource<FileRecord>('/portal/files', { pageSize: 100 }) });
export const usePortalApprovals = () =>
  useQuery({ queryKey: ['portal', 'approvals'], queryFn: () => listResource<PortalApproval>('/portal/approvals', { pageSize: 100 }) });

export function useDecideApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, decision, comment }: { id: string; decision: 'approved' | 'rejected'; comment?: string }) =>
      api.post(`/portal/approvals/${id}`, { decision, comment }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal', 'approvals'] }),
  });
}
