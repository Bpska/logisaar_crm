import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { listResource } from '@/lib/list';

export type CustomFieldType = 'text' | 'textarea' | 'number' | 'currency' | 'date' | 'boolean' | 'select' | 'multi_select' | 'url' | 'email' | 'phone';

export interface CustomFieldDef {
  id: string;
  entityType?: string;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  options: { value: string; label: string }[];
  isRequired: boolean;
  helpText: string | null;
}

export interface CreateCustomFieldInput {
  entityType: string;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  options?: { value: string; label: string }[];
  isRequired?: boolean;
  helpText?: string;
}

/** Field *definitions* (Settings > Custom Fields), distinct from the per-record values above. */
export const useCustomFieldDefinitions = (entityType?: string) =>
  useQuery({
    queryKey: ['custom-fields', 'definitions', entityType ?? 'all'],
    queryFn: () => listResource<CustomFieldDef>('/custom-fields', { entityType, pageSize: 100 }),
  });

export function useCreateCustomFieldDefinition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateCustomFieldInput) => api.post<CustomFieldDef>('/custom-fields', dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['custom-fields', 'definitions'] }),
  });
}

export function useDeleteCustomFieldDefinition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/custom-fields/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['custom-fields', 'definitions'] }),
  });
}

export interface CustomFieldValues {
  entityType: string;
  entityId: string;
  values: Record<string, unknown>;
  fields: CustomFieldDef[];
}

export const customFieldKeys = {
  values: (entityType: string, entityId: string) => ['custom-fields', 'values', entityType, entityId] as const,
};

export const useCustomFieldValues = (entityType: string, entityId: string | undefined) =>
  useQuery({
    queryKey: customFieldKeys.values(entityType, entityId ?? ''),
    queryFn: () => api.get<CustomFieldValues>(`/custom-fields/values/${entityType}/${entityId}`),
    enabled: !!entityId,
  });

export function useSetCustomFieldValues(entityType: string, entityId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: Record<string, unknown>) => api.put<CustomFieldValues>(`/custom-fields/values/${entityType}/${entityId}`, { values }),
    onSuccess: (data) => qc.setQueryData(customFieldKeys.values(entityType, entityId), data),
  });
}
