import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { Conversation, Message, Template } from '@/types';

export const commsKeys = {
  conversations: (clientId?: string) => ['conversations', clientId ?? 'all'] as const,
  conversation: (id: string) => ['conversations', 'detail', id] as const,
  emailTemplates: ['templates', 'email'] as const,
  whatsappTemplates: ['templates', 'whatsapp'] as const,
  emailStatus: ['comms', 'email-status'] as const,
};

export interface InboxQueryParams extends ListParams {
  channel?: string;
  unread?: boolean;
  assigneeId?: string;
}

export const useConversations = (clientId?: string, params: InboxQueryParams = {}) =>
  useQuery({
    queryKey: [...commsKeys.conversations(clientId), params],
    queryFn: () => listResource<Conversation>('/conversations', { ...params, clientId, pageSize: params.pageSize ?? 50 }),
  });

export const useConversation = (id: string | undefined) =>
  useQuery({
    queryKey: commsKeys.conversation(id ?? ''),
    queryFn: () => api.get<Conversation>(`/conversations/${id}`),
    enabled: Boolean(id),
  });

export function useMarkConversationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<Conversation>(`/conversations/${id}/read`),
    onSuccess: (conv) => {
      qc.setQueryData(commsKeys.conversation(conv.id), conv);
      qc.invalidateQueries({ queryKey: commsKeys.conversations() });
    },
  });
}

export function useAssignConversation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, userId }: { id: string; userId?: string }) => api.post<Conversation>(`/conversations/${id}/assign`, { userId }),
    onSuccess: (conv) => {
      qc.setQueryData(commsKeys.conversation(conv.id), conv);
      qc.invalidateQueries({ queryKey: commsKeys.conversations() });
    },
  });
}

/** Whether outbound email (SMTP/Resend) is configured, for the Settings -> Email panel. */
export const useEmailStatus = () => useQuery({ queryKey: commsKeys.emailStatus, queryFn: () => api.get<{ provider: string; configured: boolean; fromAddress: string }>('/comms/email/status') });

/** Flatten conversations to a single chronological timeline (messages carry their channel). */
export function toTimeline(conversations: Conversation[] | undefined): Message[] {
  const out: Message[] = [];
  for (const c of conversations ?? []) {
    for (const m of c.messages ?? []) out.push({ ...m, channel: m.channel ?? c.channel });
  }
  return out.sort((a, b) => new Date(a.sentAt ?? a.createdAt).getTime() - new Date(b.sentAt ?? b.createdAt).getTime());
}

export const useEmailTemplates = () =>
  useQuery({ queryKey: commsKeys.emailTemplates, queryFn: () => listResource<Template>('/email-templates', { pageSize: 100 }), staleTime: 5 * 60_000 });

export const useWhatsappTemplates = () =>
  useQuery({
    queryKey: commsKeys.whatsappTemplates,
    queryFn: () => listResource<Template>('/whatsapp-templates', { pageSize: 100 }),
    staleTime: 5 * 60_000,
  });

export interface EmailPayload {
  clientId?: string;
  leadId?: string;
  contactId?: string;
  to: string;
  subject: string;
  html: string;
  templateId?: string;
}
export interface WhatsappPayload {
  clientId?: string;
  leadId?: string;
  contactId?: string;
  to: string;
  templateName?: string;
  text?: string;
}

export function useSendEmail(clientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: EmailPayload) => api.post('/comms/email/send', p),
    onSuccess: () => qc.invalidateQueries({ queryKey: commsKeys.conversations(clientId) }),
  });
}

export function useSendWhatsapp(clientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: WhatsappPayload) => api.post('/comms/whatsapp/send', p),
    onSuccess: () => qc.invalidateQueries({ queryKey: commsKeys.conversations(clientId) }),
  });
}

export function useAddNote(clientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post('/conversations', { clientId, channel: 'note', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: commsKeys.conversations(clientId) }),
  });
}

/** Posts an internal note inline in an existing conversation's thread (inbox composer's "internal note" toggle). */
export function useAddConversationNote(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post<Message>(`/conversations/${conversationId}/notes`, { body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: commsKeys.conversation(conversationId) });
      qc.invalidateQueries({ queryKey: commsKeys.conversations() });
    },
  });
}

/** Generic email send for the unified inbox composer: works off whichever party the conversation is linked to. */
export function useSendEmailGeneric(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: EmailPayload) => api.post<Message>('/comms/email/send', p),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: commsKeys.conversation(conversationId) });
      qc.invalidateQueries({ queryKey: commsKeys.conversations() });
    },
  });
}

/** Generic WhatsApp send for the unified inbox composer. */
export function useSendWhatsappGeneric(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: WhatsappPayload) => api.post<Message>('/comms/whatsapp/send', p),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: commsKeys.conversation(conversationId) });
      qc.invalidateQueries({ queryKey: commsKeys.conversations() });
    },
  });
}
