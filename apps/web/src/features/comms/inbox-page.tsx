import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mail, MessageCircle, Phone, Search, StickyNote } from 'lucide-react';
import type { Channel } from '@logisaar/shared-types';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { humanize, timeAgo } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import { cn } from '@/lib/utils';
import { useConversation, useConversations, useMarkConversationRead } from './api';
import { Composer } from './composer';
import { filterConversations, mergeThread } from './thread';

const ICONS = { email: Mail, whatsapp: MessageCircle, call: Phone, note: StickyNote } as const satisfies Record<Channel, unknown>;
const CHANNEL_TABS: { value: Channel | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'email', label: 'Email' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'call', label: 'Calls' },
];

export default function InboxPage() {
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [q, setQ] = useState('');
  const [channel, setChannel] = useState<Channel | 'all'>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Deep link from global search: /inbox?conversation=<id>
  const [params] = useSearchParams();
  const linkedId = params.get('conversation');
  useEffect(() => setSelectedId(null), [linkedId]);

  const { data, isLoading, error, refetch } = useConversations(undefined, { sort: '-lastMessageAt', pageSize: 100 });
  const filtered = useMemo(
    () => filterConversations(data?.data, { q, channel: channel === 'all' ? null : channel, unreadOnly, assignedToMe, currentUserId }),
    [data, q, channel, unreadOnly, assignedToMe, currentUserId],
  );

  const selected = selectedId ?? linkedId ?? filtered[0]?.id ?? null;
  const detail = useConversation(selected ?? undefined);
  const markRead = useMarkConversationRead();

  const selectConversation = (id: string) => {
    setSelectedId(id);
    const conv = filtered.find((c) => c.id === id);
    if (conv?.unreadCount) markRead.mutate(id);
  };

  return (
    <div>
      <PageHeader title="Inbox" description="A unified view of email, WhatsApp, calls and internal notes across clients and leads." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-64" />
      ) : !data?.data.length ? (
        <EmptyState icon={Mail} title="No conversations yet" description="Messages sent from a client's Communication tab appear here." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <Card className="flex max-h-[calc(100vh-220px)] flex-col overflow-hidden">
            <div className="space-y-2 border-b p-3">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Search conversations…" className="pl-8" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div className="flex flex-wrap gap-1">
                {CHANNEL_TABS.map((t) => (
                  <Button key={t.value} size="sm" variant={channel === t.value ? 'default' : 'outline'} onClick={() => setChannel(t.value)} className="h-7 px-2 text-xs">
                    {t.label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant={unreadOnly ? 'default' : 'outline'} onClick={() => setUnreadOnly((v) => !v)} className="h-7 px-2 text-xs">
                  Unread
                </Button>
                <Button size="sm" variant={assignedToMe ? 'default' : 'outline'} onClick={() => setAssignedToMe((v) => !v)} className="h-7 px-2 text-xs">
                  Assigned to me
                </Button>
              </div>
            </div>
            <ul className="flex-1 divide-y overflow-y-auto">
              {!filtered.length && <li className="p-4 text-sm text-muted-foreground">No conversations match these filters.</li>}
              {filtered.map((c) => {
                const Icon = ICONS[c.channel] ?? Mail;
                const isSelected = c.id === selected;
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => selectConversation(c.id)}
                      className={cn('flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50', isSelected && 'bg-muted')}
                    >
                      <div className="rounded-full bg-accent p-2 text-accent-foreground">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate font-medium">{c.client?.name ?? c.lead?.name ?? c.participantAddress ?? 'Unknown'}</p>
                          <span className="text-xs text-muted-foreground">{humanize(c.channel)}</span>
                          {!!c.unreadCount && <Badge className="h-4 min-w-4 justify-center px-1 text-[10px]">{c.unreadCount}</Badge>}
                        </div>
                        <p className="truncate text-sm text-muted-foreground">{c.subject ?? c.lastMessagePreview ?? ''}</p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(c.lastMessageAt)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card className="flex max-h-[calc(100vh-220px)] flex-col overflow-hidden">
            {!selected ? (
              <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">Select a conversation</div>
            ) : detail.isLoading ? (
              <Skeleton className="m-4 h-48" />
            ) : detail.error || !detail.data ? (
              <ErrorState error={detail.error} onRetry={() => detail.refetch()} />
            ) : (
              <>
                <div className="flex items-center justify-between border-b p-3">
                  <div>
                    <p className="font-medium">{detail.data.client?.name ?? detail.data.lead?.name ?? detail.data.participantAddress ?? 'Unknown'}</p>
                    <p className="text-xs text-muted-foreground">{detail.data.subject ?? detail.data.participantAddress}</p>
                  </div>
                  {detail.data.status && <Badge variant="outline">{humanize(detail.data.status)}</Badge>}
                </div>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {mergeThread([detail.data]).map((m) => {
                    const Icon = ICONS[m.channel] ?? Mail;
                    const isNote = m.channel === 'note';
                    const isOutbound = m.direction === 'outbound';
                    return (
                      <div key={m.id} className={cn('flex gap-2', isOutbound && !isNote && 'flex-row-reverse')}>
                        <div className={cn('mt-1 rounded-full p-1.5', isNote ? 'bg-amber-100 text-amber-700' : 'bg-accent text-accent-foreground')}>
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className={cn('max-w-[75%] rounded-lg px-3 py-2 text-sm', isNote ? 'bg-amber-50 text-amber-900' : isOutbound ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
                          {m.subject && <p className="mb-1 font-medium">{m.subject}</p>}
                          <p className="whitespace-pre-wrap">{m.body}</p>
                          <p className={cn('mt-1 text-[10px] opacity-70')}>{timeAgo(m.sentAt ?? m.createdAt)}</p>
                        </div>
                      </div>
                    );
                  })}
                  {!detail.data.messages?.length && <p className="text-sm text-muted-foreground">No messages yet.</p>}
                </div>
                <Composer conversation={detail.data} />
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
