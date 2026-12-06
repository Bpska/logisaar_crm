import { useState } from 'react';
import { LogOut, ShieldCheck, ShieldOff } from 'lucide-react';
import { toast } from 'sonner';
import type { TwoFactorSetupResponse } from '@logisaar/shared-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/empty-state';
import {
  useDisableTwoFactor,
  useEnableTwoFactor,
  useLogoutAll,
  useRegenerateBackupCodes,
  useRevokeSession,
  useSessions,
  useTwoFactorSetup,
  useTwoFactorStatus,
} from '@/features/auth/api';
import { TwoFactorForm } from '@/features/auth/two-factor-form';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, timeAgo } from '@/lib/format';

export function BackupCodesList({ codes }: { codes: string[] }) {
  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
      <p className="text-sm font-medium">Backup codes</p>
      <p className="text-xs text-muted-foreground">Each code works once. Store them somewhere safe; they will not be shown again.</p>
      <ul className="grid grid-cols-2 gap-1 font-mono text-sm" aria-label="Backup codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          void navigator.clipboard?.writeText(codes.join('\n'));
          toast.success('Backup codes copied');
        }}
      >
        Copy codes
      </Button>
    </div>
  );
}

function TwoFactorCard() {
  const status = useTwoFactorStatus();
  const setup = useTwoFactorSetup();
  const enable = useEnableTwoFactor();
  const disable = useDisableTwoFactor();
  const regenerate = useRegenerateBackupCodes();
  const [pending, setPending] = useState<TwoFactorSetupResponse | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [mode, setMode] = useState<'idle' | 'disable' | 'regenerate'>('idle');
  const [error, setError] = useState<string | null>(null);

  if (status.error) return <ErrorState error={status.error} onRetry={() => status.refetch()} />;
  if (status.isLoading || !status.data) return <Skeleton className="h-40" />;
  const enabled = status.data.enabled;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Two-factor authentication</CardTitle>
          <Badge variant={enabled ? 'default' : 'secondary'}>{enabled ? 'Enabled' : 'Off'}</Badge>
        </div>
        <CardDescription>Require a code from an authenticator app (Google Authenticator, Authy, 1Password) when signing in.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {codes && <BackupCodesList codes={codes} />}

        {!enabled && !pending && (
          <Button
            onClick={() =>
              setup.mutate(undefined, {
                onSuccess: (res) => {
                  setPending(res);
                  setError(null);
                },
                onError: (e) => toast.error(getErrorMessage(e)),
              })
            }
            disabled={setup.isPending}
          >
            <ShieldCheck /> Set up 2FA
          </Button>
        )}

        {!enabled && pending && (
          <div className="grid gap-4 sm:grid-cols-[auto,1fr]">
            <img src={pending.qrCodeDataUrl} alt="Scan this QR code with your authenticator app" className="h-44 w-44 rounded-md border bg-white p-1" />
            <div className="space-y-3">
              <p className="text-sm">Scan the QR code, or enter this key manually:</p>
              <code className="block break-all rounded bg-muted px-2 py-1 text-xs" data-testid="totp-secret">
                {pending.secret}
              </code>
              <TwoFactorForm
                allowBackupCode={false}
                submitLabel="Enable"
                pending={enable.isPending}
                error={error}
                onCancel={() => setPending(null)}
                onSubmit={async (code) => {
                  try {
                    const res = await enable.mutateAsync(code);
                    setCodes(res.backupCodes);
                    setPending(null);
                    setError(null);
                    toast.success('Two-factor authentication enabled');
                  } catch (e) {
                    setError(getErrorMessage(e));
                  }
                }}
              />
            </div>
          </div>
        )}

        {enabled && mode === 'idle' && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm text-muted-foreground">
              Enabled {formatDateTime(status.data.enabledAt)} · {status.data.backupCodesRemaining} backup codes left
            </p>
            <Button variant="outline" onClick={() => setMode('regenerate')}>
              New backup codes
            </Button>
            <Button variant="destructive" onClick={() => setMode('disable')}>
              <ShieldOff /> Disable
            </Button>
          </div>
        )}

        {enabled && mode !== 'idle' && (
          <div className="max-w-sm">
            <p className="mb-2 text-sm">{mode === 'disable' ? 'Confirm with a code to turn 2FA off.' : 'Confirm with a code from your app to replace your backup codes.'}</p>
            <TwoFactorForm
              allowBackupCode={mode === 'disable'}
              submitLabel={mode === 'disable' ? 'Disable 2FA' : 'Generate'}
              pending={disable.isPending || regenerate.isPending}
              error={error}
              onCancel={() => {
                setMode('idle');
                setError(null);
              }}
              onSubmit={async (code) => {
                try {
                  if (mode === 'disable') {
                    await disable.mutateAsync(code);
                    setCodes(null);
                    toast.success('Two-factor authentication disabled');
                  } else {
                    setCodes((await regenerate.mutateAsync(code)).backupCodes);
                  }
                  setMode('idle');
                  setError(null);
                } catch (e) {
                  setError(getErrorMessage(e));
                }
              }}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SessionsCard() {
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const logoutAll = useLogoutAll();
  const [confirmAll, setConfirmAll] = useState(false);
  if (sessions.error) return <ErrorState error={sessions.error} onRetry={() => sessions.refetch()} />;
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Active sessions</CardTitle>
          <Button variant="outline" size="sm" onClick={() => setConfirmAll(true)}>
            <LogOut /> Sign out everywhere
          </Button>
        </div>
        <CardDescription>Devices currently signed in to your account.</CardDescription>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Device</TableHead>
            <TableHead>IP address</TableHead>
            <TableHead>Last active</TableHead>
            <TableHead>Signed in</TableHead>
            <TableHead className="w-24" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sessions.isLoading && (
            <TableRow>
              <TableCell colSpan={5}>
                <Skeleton className="h-8" />
              </TableCell>
            </TableRow>
          )}
          {sessions.data?.map((s) => (
            <TableRow key={s.id}>
              <TableCell>
                <span className="font-medium">{s.deviceLabel ?? 'Unknown device'}</span>
                {s.current && (
                  <Badge variant="secondary" className="ml-2">
                    This device
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">{s.ip ?? '-'}</TableCell>
              <TableCell>{timeAgo(s.lastSeenAt)}</TableCell>
              <TableCell className="text-muted-foreground">{formatDateTime(s.createdAt)}</TableCell>
              <TableCell>
                {!s.current && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(s.id, { onSuccess: () => toast.success('Session revoked'), onError: (e) => toast.error(getErrorMessage(e)) })}
                  >
                    Revoke
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Sign out of all devices?"
        description="Every session, including this one, will be signed out."
        confirmLabel="Sign out everywhere"
        destructive
        loading={logoutAll.isPending}
        onConfirm={() => logoutAll.mutate(undefined, { onError: (e) => toast.error(getErrorMessage(e)) })}
      />
    </Card>
  );
}

export function SecurityPanel() {
  return (
    <div className="max-w-4xl space-y-4">
      <TwoFactorCard />
      <SessionsCard />
    </div>
  );
}
