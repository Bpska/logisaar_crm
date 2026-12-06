import { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@/lib/api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => {
        if (error instanceof ApiClientError && error.statusCode >= 400 && error.statusCode < 500) return false;
        return count < 2;
      },
    },
  },
});
