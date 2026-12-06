import type { Conversation, Message } from '@/types';

export interface ThreadMessage extends Message {
  conversationId: string;
}

/** Merges every conversation's messages into one chronological timeline, oldest first. */
export function mergeThread(conversations: Conversation[] | undefined): ThreadMessage[] {
  const out: ThreadMessage[] = [];
  for (const c of conversations ?? []) {
    for (const m of c.messages ?? []) out.push({ ...m, channel: m.channel ?? c.channel, conversationId: m.conversationId ?? c.id });
  }
  return out.sort((a, b) => messageTime(a) - messageTime(b));
}

function messageTime(m: Message): number {
  return new Date(m.sentAt ?? m.createdAt).getTime();
}

export interface InboxFilters {
  q?: string;
  channel?: string | null;
  unreadOnly?: boolean;
  assignedToMe?: boolean;
  currentUserId?: string;
}

/** Client-side refinement of a conversation list (search by subject/participant/preview, unread, assigned-to-me). */
export function filterConversations(conversations: Conversation[] | undefined, filters: InboxFilters): Conversation[] {
  const q = filters.q?.trim().toLowerCase();
  return (conversations ?? []).filter((c) => {
    if (filters.channel && c.channel !== filters.channel) return false;
    if (filters.unreadOnly && !c.unreadCount) return false;
    if (filters.assignedToMe && c.assigneeId !== filters.currentUserId) return false;
    if (q) {
      const haystack = [c.subject, c.participantAddress, c.client?.name, c.lastMessagePreview].filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/** Total unread count across the given conversations, for a sidebar/tab badge. */
export function totalUnread(conversations: Conversation[] | undefined): number {
  return (conversations ?? []).reduce((sum, c) => sum + (c.unreadCount ?? 0), 0);
}
