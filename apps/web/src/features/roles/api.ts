import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginatedResponse, Permission } from '@logisaar/shared-types';
import { api } from '@/lib/api';

export interface RoleSummary {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: Permission[];
  userCount: number;
}

export interface PermissionDef {
  id: string;
  key: string;
  resource: string;
  action: string;
  description: string | null;
}

export interface RolePermissions {
  roleId: string;
  roleName: string;
  isSystem: boolean;
  editable: boolean;
  permissionIds: string[];
  permissions: Permission[];
}

export const roleKeys = {
  all: ['roles'] as const,
  list: ['roles', 'list'] as const,
  catalogue: ['roles', 'catalogue'] as const,
  permissions: (id: string) => ['roles', 'permissions', id] as const,
};

export const useRoles = () => useQuery({ queryKey: roleKeys.list, queryFn: () => api.get<PaginatedResponse<RoleSummary>>('/roles', { pageSize: 100 }) });
export const usePermissionCatalogue = () => useQuery({ queryKey: roleKeys.catalogue, queryFn: () => api.get<PermissionDef[]>('/permissions'), staleTime: 10 * 60_000 });
export const useRolePermissions = (id: string | undefined) =>
  useQuery({ queryKey: roleKeys.permissions(id ?? ''), queryFn: () => api.get<RolePermissions>(`/roles/${id}/permissions`), enabled: !!id });

export function useSaveRolePermissions(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (permissionIds: string[]) => api.put<RoleSummary>(`/roles/${id}/permissions`, { permissionIds }),
    onSuccess: () => qc.invalidateQueries({ queryKey: roleKeys.all }),
  });
}
