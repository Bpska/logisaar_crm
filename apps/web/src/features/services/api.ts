import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';
import type { ClientService, RetainerUsage } from '@/types';

export const useClientServices = (clientId: string | undefined) =>
  useQuery({
    queryKey: ['client-services', 'list', clientId],
    queryFn: () => listResource<ClientService>('/client-services', { clientId, pageSize: 50 }),
    enabled: !!clientId,
  });

export const useRetainerUsage = (clientServiceId: string | undefined) =>
  useQuery({
    queryKey: ['client-services', 'retainer', clientServiceId],
    queryFn: () => api.get<RetainerUsage>(`/client-services/${clientServiceId}/retainer`),
    enabled: !!clientServiceId,
  });
