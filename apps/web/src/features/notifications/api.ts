import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NotificationPreferenceDto, NotificationPreferencesResponse } from '@logisaar/shared-types';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';
import type { AppNotification } from '@/types';

export const notificationKeys = {
  all: ['notifications'] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  preferences: ['notification-preferences'] as const,
};

export const useNotifications = () =>
  useQuery({
    queryKey: notificationKeys.all,
    queryFn: () => listResource<AppNotification>('/notifications', { pageSize: 20, sort: '-createdAt' }),
    refetchInterval: 120_000,
  });

/** True unread total (the list above only holds the latest 20). Shares the `notifications` key prefix, so socket invalidations refresh it. */
export const useUnreadNotificationCount = () =>
  useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    refetchInterval: 120_000,
  });

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ updated: number }>('/notifications/read-all'),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export const useNotificationPreferences = () =>
  useQuery({
    queryKey: notificationKeys.preferences,
    queryFn: () => api.get<NotificationPreferencesResponse>('/notifications/preferences'),
  });

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (preferences: NotificationPreferenceDto[]) => api.put<NotificationPreferencesResponse>('/notifications/preferences', { preferences }),
    onSuccess: (data) => qc.setQueryData(notificationKeys.preferences, data),
  });
}
