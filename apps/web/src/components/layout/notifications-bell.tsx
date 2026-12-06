import { Bell, CheckCheck, Mail, Settings } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications, useUnreadNotificationCount } from '@/features/notifications/api';
import { useNotificationSocket } from '@/features/notifications/use-notification-socket';
import { cn } from '@/lib/utils';
import { timeAgo } from '@/lib/format';

export function NotificationsBell() {
  useNotificationSocket();
  const { data } = useNotifications();
  const { data: countData } = useUnreadNotificationCount();
  const markRead = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const navigate = useNavigate();
  const items = data?.data ?? [];
  // The server count covers every unread item, not only the latest page loaded here.
  const unread = countData?.count ?? items.filter((n) => !n.readAt).length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}>
          <Bell />
          {unread > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          <div className="flex items-center gap-1">
            {unread > 0 && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => markAll.mutate()} disabled={markAll.isPending}>
                <CheckCheck /> Mark all read
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
              <Link to="/settings/notifications" aria-label="Notification preferences">
                <Settings />
              </Link>
            </Button>
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {items.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</p>}
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              className={cn('flex w-full flex-col gap-0.5 border-b px-4 py-3 text-left last:border-0 hover:bg-muted/60', !n.readAt && 'bg-accent/50')}
              onClick={() => {
                if (!n.readAt) markRead.mutate(n.id);
                if (n.link) navigate(n.link);
              }}
            >
              <span className="text-sm font-medium">{n.title}</span>
              {n.body && <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>}
              <span className="flex items-center gap-2 text-xs text-muted-foreground">
                {timeAgo(n.createdAt)}
                {n.digestedAt && (
                  <span className="inline-flex items-center gap-1" title={`Included in your email digest ${timeAgo(n.digestedAt)}`}>
                    <Mail className="h-3 w-3" /> In email digest
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
