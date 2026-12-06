import { useQuery } from '@tanstack/react-query';
import { listResource, type ListParams } from '@/lib/list';
import type { User } from '@/types';

export const userKeys = {
  all: ['users'] as const,
  list: (p?: ListParams) => ['users', 'list', p] as const,
};

export const useUsers = (params: ListParams = { pageSize: 100 }) =>
  useQuery({ queryKey: userKeys.list(params), queryFn: () => listResource<User>('/users', params), staleTime: 5 * 60_000 });
