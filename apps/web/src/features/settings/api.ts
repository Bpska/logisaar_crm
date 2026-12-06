import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Organization } from '@/types';

export const useOrganization = () => useQuery({ queryKey: ['settings', 'organization'], queryFn: () => api.get<Organization>('/settings/organization') });

export function useUpdateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: Partial<Organization>) => api.patch<Organization>('/settings/organization', dto),
    onSuccess: (org) => {
      qc.setQueryData(['settings', 'organization'], org);
      qc.invalidateQueries({ queryKey: ['portal', 'me'] });
    },
  });
}
