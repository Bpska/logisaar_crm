import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_URL, api, buildQueryString, normalizeError } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import { useAuthStore } from '@/stores/auth';
import type { DashboardData } from '@/types';
import type {
  ClientLtvReport,
  CustomReport,
  CustomReportEntity,
  CustomReportResult,
  LeadSourceRoiReport,
  ProjectProfitabilityParams,
  ProjectProfitabilityReport,
  ReportFormat,
  ReportRangeParams,
  RetentionReport,
  RevenueByServiceReport,
  RunCustomReportInput,
  SalesFunnelParams,
  SalesFunnelReport,
  SaveCustomReportInput,
  ScheduledReport,
  ScheduledReportInput,
  ScheduledReportRunResult,
  SlaReport,
  UtilizationParams,
  UtilizationReport,
} from './types';

export const reportKeys = {
  all: ['reports'] as const,
  dashboard: ['reports', 'dashboard'] as const,
  analytics: (name: string, params: object) => ['reports', 'analytics', name, params] as const,
  customEntities: ['reports', 'custom', 'entities'] as const,
  customList: (p?: ListParams) => ['reports', 'custom', 'list', p] as const,
  customAll: ['reports', 'custom'] as const,
  scheduledList: (p?: ListParams) => ['reports', 'scheduled', 'list', p] as const,
  scheduledAll: ['reports', 'scheduled'] as const,
};

export const useDashboard = () =>
  useQuery({ queryKey: reportKeys.dashboard, queryFn: () => api.get<DashboardData>('/reports/dashboard'), staleTime: 60_000 });

// ----- Analytics ---------------------------------------------------------------------

const analytics = <T, P extends object>(name: string, path: string) =>
  function useAnalyticsReport(params: P) {
    return useQuery({
      queryKey: reportKeys.analytics(name, params),
      queryFn: () => api.get<T>(path, params as Record<string, string | number | undefined>),
      placeholderData: keepPreviousData,
      staleTime: 60_000,
    });
  };

export const useSalesFunnel = analytics<SalesFunnelReport, SalesFunnelParams>('sales-funnel', '/reports/sales-funnel');
export const useLeadSourceRoi = analytics<LeadSourceRoiReport, ReportRangeParams>('lead-source-roi', '/reports/lead-source-roi');
export const useRevenueByService = analytics<RevenueByServiceReport, ReportRangeParams>('revenue-by-service', '/reports/revenue-by-service');
export const useUtilization = analytics<UtilizationReport, UtilizationParams>('utilization', '/reports/utilization');
export const useProjectProfitability = analytics<ProjectProfitabilityReport, ProjectProfitabilityParams>('project-profitability', '/reports/project-profitability');
export const useClientLtv = analytics<ClientLtvReport, ReportRangeParams>('client-ltv', '/reports/client-ltv');
export const useRetention = analytics<RetentionReport, ReportRangeParams>('retention', '/reports/retention');
export const useSla = analytics<SlaReport, ReportRangeParams>('sla', '/reports/sla');

// ----- File downloads (CSV / PDF) ------------------------------------------------------

function fileNameFrom(res: Response, fallback: string): string {
  const cd = res.headers.get('Content-Disposition') ?? '';
  const m = /filename="?([^";]+)"?/i.exec(cd);
  return m?.[1] ?? fallback;
}

/** Fetches a report file with the session token and saves it (a plain `<a href>` can't send the header). */
export async function downloadReportFile(method: 'GET' | 'POST', path: string, opts: { params?: Record<string, string>; body?: unknown; fallbackName: string }): Promise<void> {
  const token = useAuthStore.getState().accessToken;
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API_URL}${path}${buildQueryString(opts.params)}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw normalizeError(res.status, await res.json().catch(() => null));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = fileNameFrom(res, opts.fallbackName);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const exportCustomReport = (input: RunCustomReportInput, format: ReportFormat) =>
  downloadReportFile('POST', '/reports/custom/export', { params: { format }, body: input, fallbackName: `${input.entity}-report.${format}` });

export const exportSavedCustomReport = (report: Pick<CustomReport, 'id' | 'name'>, format: ReportFormat) =>
  downloadReportFile('GET', `/reports/custom/${report.id}/export`, { params: { format }, fallbackName: `${report.name}.${format}` });

// ----- Custom report builder ---------------------------------------------------------

export const useCustomReportEntities = () =>
  useQuery({ queryKey: reportKeys.customEntities, queryFn: () => api.get<CustomReportEntity[]>('/reports/custom/entities'), staleTime: 5 * 60_000 });

export const useRunCustomReport = () =>
  useMutation({ mutationFn: (input: RunCustomReportInput) => api.post<CustomReportResult>('/reports/custom/run', input) });

export const useCustomReports = (params: ListParams = { pageSize: 100, sort: '-updatedAt' }) =>
  useQuery({ queryKey: reportKeys.customList(params), queryFn: () => listResource<CustomReport>('/reports/custom', params) });

export function useCreateCustomReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveCustomReportInput) => api.post<CustomReport>('/reports/custom', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.customAll }),
  });
}

export function useUpdateCustomReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<SaveCustomReportInput> & { id: string }) => api.patch<CustomReport>(`/reports/custom/${id}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.customAll }),
  });
}

export function useDeleteCustomReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/reports/custom/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.customAll }),
  });
}

export const useRunSavedCustomReport = () =>
  useMutation({ mutationFn: (id: string) => api.post<CustomReportResult>(`/reports/custom/${id}/run`) });

// ----- Scheduled reports -------------------------------------------------------------

export const useScheduledReports = (params: ListParams = { pageSize: 100, sort: 'nextRunAt' }) =>
  useQuery({ queryKey: reportKeys.scheduledList(params), queryFn: () => listResource<ScheduledReport>('/reports/scheduled', params) });

export function useCreateScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ScheduledReportInput) => api.post<ScheduledReport>('/reports/scheduled', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.scheduledAll }),
  });
}

export function useUpdateScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<ScheduledReportInput> & { id: string }) => api.patch<ScheduledReport>(`/reports/scheduled/${id}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.scheduledAll }),
  });
}

export function useDeleteScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/reports/scheduled/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.scheduledAll }),
  });
}

export function useRunScheduledReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<ScheduledReportRunResult>(`/reports/scheduled/${id}/run`),
    onSuccess: () => qc.invalidateQueries({ queryKey: reportKeys.scheduledAll }),
  });
}
