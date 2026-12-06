import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { EmailSequence, SequenceEnrollment, SequenceStep } from './types';

export const sequenceKeys = {
  list: ['email-sequences'] as const,
  detail: (id: string) => ['email-sequences', id] as const,
  enrollments: (id: string) => ['email-sequences', id, 'enrollments'] as const,
};

export const useEmailSequences = (params: ListParams = {}) =>
  useQuery({ queryKey: [...sequenceKeys.list, params], queryFn: () => listResource<EmailSequence>('/email-sequences', { pageSize: 50, ...params }) });

export const useEmailSequence = (id: string | undefined) =>
  useQuery({ queryKey: sequenceKeys.detail(id ?? ''), queryFn: () => api.get<EmailSequence>(`/email-sequences/${id}`), enabled: Boolean(id) });

export const useSequenceEnrollments = (id: string | undefined) =>
  useQuery({ queryKey: sequenceKeys.enrollments(id ?? ''), queryFn: () => api.get<SequenceEnrollment[]>(`/email-sequences/${id}/enrollments`), enabled: Boolean(id) });

export function useCreateSequence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { name: string; description?: string }) => api.post<EmailSequence>('/email-sequences', dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: sequenceKeys.list }),
  });
}

export function useReplaceSteps(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (steps: Pick<SequenceStep, 'order' | 'delayHours' | 'emailTemplateId'>[]) => api.put<EmailSequence>(`/email-sequences/${id}/steps`, { steps }),
    onSuccess: (seq) => {
      qc.setQueryData(sequenceKeys.detail(id), seq);
      qc.invalidateQueries({ queryKey: sequenceKeys.list });
    },
  });
}

export function useEnrollInSequence(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { email?: string; leadId?: string; contactId?: string; clientId?: string }) => api.post<SequenceEnrollment>(`/email-sequences/${id}/enroll`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: sequenceKeys.enrollments(id) }),
  });
}

export function useStopEnrollment(sequenceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enrollmentId: string) => api.post<SequenceEnrollment>(`/email-sequences/enrollments/${enrollmentId}/stop`),
    onSuccess: () => qc.invalidateQueries({ queryKey: sequenceKeys.enrollments(sequenceId) }),
  });
}
