import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AuthTokens,
  AuthUser,
  BackupCodesResponse,
  SessionDto,
  TwoFactorChallenge,
  TwoFactorSetupResponse,
  TwoFactorStatus,
} from '@logisaar/shared-types';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/query';
import { useAuthStore } from '@/stores/auth';

export type LoginResponse = AuthTokens & { user: AuthUser };
export type LoginResult = LoginResponse | TwoFactorChallenge;

export const isTwoFactorChallenge = (r: LoginResult): r is TwoFactorChallenge => 'requires2fa' in r && r.requires2fa === true;

/** Password step. Resolves to a 2FA challenge when the account has TOTP enabled (no session yet). */
export function useLogin() {
  return useMutation({
    mutationFn: (vars: { email: string; password: string }) => api.post<LoginResult>('/auth/login', vars, { skipAuth: true }),
    onSuccess: (res) => {
      if (!isTwoFactorChallenge(res)) useAuthStore.getState().setSession(res, res.user);
    },
  });
}

/** Second step: TOTP or backup code + the tempToken from the password step. */
export function useVerifyTwoFactor() {
  return useMutation({
    mutationFn: (vars: { tempToken: string; code: string }) => api.post<LoginResponse>('/auth/2fa/verify', vars, { skipAuth: true }),
    onSuccess: (res) => useAuthStore.getState().setSession(res, res.user),
  });
}

export const useForgotPassword = () =>
  useMutation({ mutationFn: (vars: { email: string }) => api.post<{ message: string }>('/auth/forgot-password', vars, { skipAuth: true }) });

export const useResetPassword = () =>
  useMutation({ mutationFn: (vars: { token: string; newPassword: string }) => api.post<{ message: string }>('/auth/reset-password', vars, { skipAuth: true }) });

export async function logoutRequest() {
  try {
    await api.post('/auth/logout');
  } catch {
    // Best effort: local session is cleared regardless.
  }
  useAuthStore.getState().logout();
  queryClient.clear();
}

export const fetchMe = () => api.get<AuthUser>('/auth/me');

// ----- Security settings ------------------------------------------------------

export const securityKeys = {
  twoFactor: ['auth', '2fa'] as const,
  sessions: ['auth', 'sessions'] as const,
};

export const useTwoFactorStatus = () => useQuery({ queryKey: securityKeys.twoFactor, queryFn: () => api.get<TwoFactorStatus>('/auth/2fa') });

export const useTwoFactorSetup = () => useMutation({ mutationFn: () => api.post<TwoFactorSetupResponse>('/auth/2fa/setup') });

export function useEnableTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.post<BackupCodesResponse>('/auth/2fa/enable', { code }),
    onSuccess: () => qc.invalidateQueries({ queryKey: securityKeys.twoFactor }),
  });
}

export function useDisableTwoFactor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.post<void>('/auth/2fa/disable', { code }),
    onSuccess: () => qc.invalidateQueries({ queryKey: securityKeys.twoFactor }),
  });
}

export function useRegenerateBackupCodes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.post<BackupCodesResponse>('/auth/2fa/backup-codes', { code }),
    onSuccess: () => qc.invalidateQueries({ queryKey: securityKeys.twoFactor }),
  });
}

export const useSessions = () => useQuery({ queryKey: securityKeys.sessions, queryFn: () => api.get<SessionDto[]>('/auth/sessions') });

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: securityKeys.sessions }),
  });
}

export function useLogoutAll() {
  return useMutation({
    mutationFn: () => api.post<{ revoked: number }>('/auth/sessions/logout-all'),
    onSuccess: () => {
      useAuthStore.getState().logout();
      queryClient.clear();
    },
  });
}
