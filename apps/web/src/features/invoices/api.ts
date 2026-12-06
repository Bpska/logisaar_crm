import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { AgeingReport, CreditNote, Invoice, Payment, PaymentLinkResult } from '@/types';

export const invoiceKeys = {
  all: ['invoices'] as const,
  list: (p?: ListParams) => ['invoices', 'list', p] as const,
  detail: (id: string) => ['invoices', 'detail', id] as const,
  payments: (id: string) => ['invoices', 'payments', id] as const,
  creditNotes: (invoiceId?: string) => ['invoices', 'credit-notes', invoiceId] as const,
  ageing: ['reports', 'invoices', 'ageing'] as const,
};

export const useInvoices = (params: ListParams) =>
  useQuery({ queryKey: invoiceKeys.list(params), queryFn: () => listResource<Invoice>('/invoices', params), placeholderData: keepPreviousData });

export const useInvoice = (id: string | undefined) =>
  useQuery({ queryKey: invoiceKeys.detail(id ?? ''), queryFn: () => api.get<Invoice>(`/invoices/${id}`), enabled: !!id });

export const usePayments = (id: string | undefined) =>
  useQuery({
    queryKey: invoiceKeys.payments(id ?? ''),
    queryFn: () => listResource<Payment>(`/invoices/${id}/payments`, { pageSize: 100, sort: '-paidAt' }),
    enabled: !!id,
  });

export interface PaymentInput {
  amount: number;
  tdsAmount?: number;
  method: string;
  reference?: string;
  paidAt: string;
}

export function useRecordPayment(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PaymentInput) => api.post<Payment>(`/invoices/${invoiceId}/payments`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: invoiceKeys.all });
      qc.invalidateQueries({ queryKey: ['clients'] });
      qc.invalidateQueries({ queryKey: ['reports'] });
    },
  });
}

export function useCreatePaymentLink(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email?: string; phone?: string }) => api.post<PaymentLinkResult>(`/invoices/${invoiceId}/payment-link`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: invoiceKeys.detail(invoiceId) }),
  });
}

export const useCreditNotes = (invoiceId?: string) =>
  useQuery({
    queryKey: invoiceKeys.creditNotes(invoiceId),
    queryFn: () => listResource<CreditNote>('/credit-notes', invoiceId ? { invoiceId, pageSize: 100 } : { pageSize: 100 }),
  });

export function useCreateCreditNote(invoiceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { amount: number; reason: string }) => api.post<CreditNote>(`/invoices/${invoiceId}/credit-notes`, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: invoiceKeys.all });
      qc.invalidateQueries({ queryKey: invoiceKeys.creditNotes(invoiceId) });
    },
  });
}

export const useAgeingReport = () => useQuery({ queryKey: invoiceKeys.ageing, queryFn: () => api.get<AgeingReport>('/reports/invoices/ageing') });
