import type { PaginatedResponse } from '@logisaar/shared-types';
import { api } from '@/lib/api';

export type ListParams = {
  page?: number;
  pageSize?: number;
  sort?: string;
  q?: string;
  [filter: string]: string | number | boolean | undefined | null;
};

export const listResource = <T>(path: string, params?: ListParams) =>
  api.get<PaginatedResponse<T>>(path, params);

export const emptyPage = <T>(): PaginatedResponse<T> => ({
  data: [],
  meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
});
