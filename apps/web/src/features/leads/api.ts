import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DuplicateResolutionChoice,
  LeadAssignmentRuleDto,
  LeadImportField,
  LeadImportPreview,
  LeadImportResult,
  LeadReminderDto,
  LeadScoreBreakdown,
  LeadStatus,
  PaginatedResponse,
  ReminderStatus,
} from '@logisaar/shared-types';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { Client, Lead, LeadActivity } from '@/types';

export const leadKeys = {
  all: ['leads'] as const,
  list: (p?: ListParams) => ['leads', 'list', p] as const,
  detail: (id: string) => ['leads', 'detail', id] as const,
  activities: (id: string) => ['leads', 'activities', id] as const,
};

export const useLeads = (params: ListParams) =>
  useQuery({ queryKey: leadKeys.list(params), queryFn: () => listResource<Lead>('/leads', params), placeholderData: keepPreviousData });

export const useLead = (id: string | undefined) =>
  useQuery({ queryKey: leadKeys.detail(id ?? ''), queryFn: () => api.get<Lead>(`/leads/${id}`), enabled: !!id });

export type LeadInput = Partial<
  Pick<Lead, 'name' | 'email' | 'phone' | 'companyName' | 'source' | 'serviceInterest' | 'status' | 'score' | 'ownerId' | 'notes'>
>;

export function useSaveLead(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LeadInput) => (id ? api.patch<Lead>(`/leads/${id}`, input) : api.post<Lead>('/leads', input)),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export function useDeleteLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/leads/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

/** Status change with optimistic update across every cached lead list (used by Kanban drag & drop). */
export function useUpdateLeadStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: LeadStatus }) => api.patch<Lead>(`/leads/${id}/status`, { status }),
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: leadKeys.all });
      const snapshots = qc.getQueriesData<PaginatedResponse<Lead>>({ queryKey: ['leads', 'list'] });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        qc.setQueryData<PaginatedResponse<Lead>>(key, { ...data, data: data.data.map((l) => (l.id === id ? { ...l, status } : l)) });
      }
      return { snapshots };
    },
    onError: (_e, _v, ctx) => ctx?.snapshots.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export function useAssignLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ownerId }: { id: string; ownerId: string | null }) => api.post<Lead>(`/leads/${id}/assign`, { ownerId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export const useLeadActivities = (id: string | undefined) =>
  useQuery({
    queryKey: leadKeys.activities(id ?? ''),
    queryFn: () => listResource<LeadActivity>(`/leads/${id}/activities`, { pageSize: 100, sort: '-occurredAt' }),
    enabled: !!id,
  });

export function useAddLeadActivity(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { type: string; description: string }) => api.post<LeadActivity>(`/leads/${id}/activities`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.activities(id) }),
  });
}

export function useConvertLead(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      input: {
        accountManagerId?: string | null;
        createProject?: boolean;
        projectName?: string;
        projectDays?: number;
        dealValueInr?: string;
      } = {},
    ) => api.post<Client | { client: Client }>(`/leads/${id}/convert`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: leadKeys.all });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}

// ----- Lead capture: reminders, scoring, import, assignment rules -------------------

export const captureKeys = {
  reminders: (id: string) => ['leads', 'reminders', id] as const,
  rules: ['lead-assignment-rules'] as const,
  teams: ['teams', 'list'] as const,
};

export const useLeadReminders = (leadId: string | undefined) =>
  useQuery({
    queryKey: captureKeys.reminders(leadId ?? ''),
    queryFn: () => listResource<LeadReminderDto>(`/leads/${leadId}/reminders`, { pageSize: 100, sort: 'dueAt' }),
    enabled: !!leadId,
  });

export function useSaveReminder(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id?: string; title?: string; note?: string | null; dueAt?: string; status?: ReminderStatus }) =>
      id ? api.patch<LeadReminderDto>(`/leads/${leadId}/reminders/${id}`, input) : api.post<LeadReminderDto>(`/leads/${leadId}/reminders`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: captureKeys.reminders(leadId) });
      qc.invalidateQueries({ queryKey: leadKeys.all });
    },
  });
}

export function useDeleteReminder(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/leads/${leadId}/reminders/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: captureKeys.reminders(leadId) });
      qc.invalidateQueries({ queryKey: leadKeys.all });
    },
  });
}

export function useRecalculateScore(leadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ lead: Lead; breakdown: LeadScoreBreakdown }>(`/leads/${leadId}/recalculate-score`),
    onSuccess: (res) => {
      qc.setQueryData(leadKeys.detail(leadId), res.lead);
      qc.invalidateQueries({ queryKey: ['leads', 'list'] });
    },
  });
}

export function useImportPreview() {
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api.upload<LeadImportPreview>('/leads/import/preview', fd);
    },
  });
}

export function useImportLeads() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ file, mapping, source }: { file: File; mapping: Partial<Record<LeadImportField, string>>; source?: string }) => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('mapping', JSON.stringify(mapping));
      if (source) fd.append('source', source);
      return api.upload<LeadImportResult>('/leads/import', fd);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export function useResolveImport(batchId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (decisions: { duplicateId: string; action: DuplicateResolutionChoice }[]) =>
      api.post<LeadImportResult>(`/leads/import/${batchId}/resolve`, { decisions }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}

export const useAssignmentRules = () =>
  useQuery({ queryKey: captureKeys.rules, queryFn: () => listResource<LeadAssignmentRuleDto>('/lead-assignment-rules', { pageSize: 100, sort: 'priority' }) });

export type AssignmentRuleInput = Partial<Pick<LeadAssignmentRuleDto, 'name' | 'strategy' | 'priority' | 'isActive' | 'conditions' | 'targetTeamId' | 'targetUserId'>>;

export function useSaveAssignmentRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: AssignmentRuleInput & { id?: string }) =>
      id ? api.patch<LeadAssignmentRuleDto>(`/lead-assignment-rules/${id}`, input) : api.post<LeadAssignmentRuleDto>('/lead-assignment-rules', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: captureKeys.rules }),
  });
}

export function useDeleteAssignmentRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/lead-assignment-rules/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: captureKeys.rules }),
  });
}

export const useTeams = () =>
  useQuery({ queryKey: captureKeys.teams, queryFn: () => listResource<{ id: string; name: string }>('/teams', { pageSize: 100 }), staleTime: 5 * 60_000 });
