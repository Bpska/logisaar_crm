import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { connectSocket } from '@/lib/socket';
import { useAuthStore } from '@/stores/auth';
import { notificationKeys } from './api';
import type { AppNotification } from '@/types';

/** Subscribes to realtime `notification` events; refreshes the list and toasts new items. */
export function useNotificationSocket() {
  const qc = useQueryClient();
  const token = useAuthStore((s) => s.accessToken);

  useEffect(() => {
    if (!token) return;
    const socket = connectSocket();
    socket.on('notification', (n: AppNotification) => {
      qc.invalidateQueries({ queryKey: notificationKeys.all });
      if (n?.title) toast(n.title, { description: n.body ?? undefined });
    });
    socket.on('connect_error', () => {
      // Token may be stale; the REST client refreshes it on the next request and the socket retries.
    });
    return () => {
      socket.disconnect();
    };
  }, [token, qc]);
}
