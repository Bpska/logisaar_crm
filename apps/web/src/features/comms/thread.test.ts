import { describe, expect, it } from 'vitest';
import type { Conversation } from '@/types';
import { filterConversations, mergeThread, totalUnread } from './thread';

const conv = (over: Partial<Conversation>): Conversation => ({
  id: over.id ?? 'c1',
  channel: over.channel ?? 'email',
  messages: [],
  ...over,
});

describe('mergeThread', () => {
  it('merges messages from several conversations into one chronological list', () => {
    const conversations: Conversation[] = [
      conv({ id: 'c1', channel: 'email', messages: [{ id: 'm1', channel: 'email', direction: 'inbound', status: 'received', createdAt: '2024-01-01T10:00:00Z' }] }),
      conv({ id: 'c2', channel: 'whatsapp', messages: [{ id: 'm2', channel: 'whatsapp', direction: 'outbound', status: 'sent', createdAt: '2024-01-01T09:00:00Z' }] }),
    ];
    const out = mergeThread(conversations);
    expect(out.map((m) => m.id)).toEqual(['m2', 'm1']);
    expect(out[0]?.conversationId).toBe('c2');
  });

  it('prefers sentAt over createdAt for ordering', () => {
    const conversations: Conversation[] = [
      conv({ id: 'c1', messages: [{ id: 'm1', channel: 'email', direction: 'outbound', status: 'sent', createdAt: '2024-01-01T01:00:00Z', sentAt: '2024-01-01T12:00:00Z' }] }),
      conv({ id: 'c2', messages: [{ id: 'm2', channel: 'email', direction: 'inbound', status: 'received', createdAt: '2024-01-01T05:00:00Z' }] }),
    ];
    expect(mergeThread(conversations).map((m) => m.id)).toEqual(['m2', 'm1']);
  });

  it('falls back to the conversation channel when a message has none, and returns [] for undefined input', () => {
    const conversations: Conversation[] = [conv({ id: 'c1', channel: 'call', messages: [{ id: 'm1', direction: 'inbound', status: 'received', createdAt: '2024-01-01T00:00:00Z' } as never] })];
    expect(mergeThread(conversations)[0]?.channel).toBe('call');
    expect(mergeThread(undefined)).toEqual([]);
  });
});

describe('filterConversations', () => {
  const conversations: Conversation[] = [
    conv({ id: 'c1', channel: 'email', subject: 'Invoice question', participantAddress: 'a@x.com', unreadCount: 2, assigneeId: 'u1' }),
    conv({ id: 'c2', channel: 'whatsapp', subject: null, participantAddress: '+911234', unreadCount: 0, assigneeId: 'u2' }),
    conv({ id: 'c3', channel: 'email', subject: 'Renewal', client: { id: 'cl1', name: 'Acme Co' }, unreadCount: 0, assigneeId: null }),
  ];

  it('filters by channel', () => {
    expect(filterConversations(conversations, { channel: 'whatsapp' }).map((c) => c.id)).toEqual(['c2']);
  });

  it('filters unread-only', () => {
    expect(filterConversations(conversations, { unreadOnly: true }).map((c) => c.id)).toEqual(['c1']);
  });

  it('filters assigned-to-me', () => {
    expect(filterConversations(conversations, { assignedToMe: true, currentUserId: 'u2' }).map((c) => c.id)).toEqual(['c2']);
  });

  it('searches subject, participant address and client name case-insensitively', () => {
    expect(filterConversations(conversations, { q: 'invoice' }).map((c) => c.id)).toEqual(['c1']);
    expect(filterConversations(conversations, { q: 'acme' }).map((c) => c.id)).toEqual(['c3']);
    expect(filterConversations(conversations, { q: '911234' }).map((c) => c.id)).toEqual(['c2']);
  });

  it('combines filters and returns everything when none are set', () => {
    expect(filterConversations(conversations, {})).toHaveLength(3);
    expect(filterConversations(conversations, { channel: 'email', unreadOnly: true }).map((c) => c.id)).toEqual(['c1']);
  });
});

describe('totalUnread', () => {
  it('sums unreadCount across conversations, treating missing input as zero', () => {
    const conversations: Conversation[] = [conv({ id: 'c1', unreadCount: 2 }), conv({ id: 'c2', unreadCount: 3 }), conv({ id: 'c3' })];
    expect(totalUnread(conversations)).toBe(5);
    expect(totalUnread(undefined)).toBe(0);
  });
});
