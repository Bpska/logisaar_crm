import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, getErrorMessage } from '@/lib/api';
import { listResource } from '@/lib/list';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/permissions';

interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const useApiKeys = () => useQuery({ queryKey: ['api-keys'], queryFn: () => listResource<ApiKeyRow>('/api-keys', { pageSize: 50 }) });

function useCreateApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<ApiKeyRow & { key: string }>('/api-keys', { name, scopes: ['full'] }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });
}

function useRevokeApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/api-keys/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['api-keys'] }),
  });
}

export function ApiKeysPanel() {
  const can = useCan();
  const canManage = can('settings:manage');
  const { data, isLoading, error, refetch } = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [name, setName] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const onCreate = () => {
    create.mutate(name.trim(), {
      onSuccess: (row) => {
        setRevealedKey(row.key);
        setName('');
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  };

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <div className="max-w-3xl space-y-4">
      {revealedKey && (
        <Card className="border-amber-400 bg-amber-50 dark:bg-amber-950/30">
          <CardHeader>
            <CardTitle className="text-base">Copy your API key now</CardTitle>
            <CardDescription>This is shown once. It cannot be retrieved again — if you lose it, revoke it and generate a new one.</CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded bg-background px-3 py-2 text-sm">{revealedKey}</code>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void navigator.clipboard.writeText(revealedKey);
                toast.success('Copied to clipboard');
              }}
            >
              <Copy className="mr-1 h-3.5 w-3.5" /> Copy
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRevealedKey(null)}>
              Done
            </Button>
          </CardContent>
        </Card>
      )}

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Generate a new API key</CardTitle>
            <CardDescription>Grants every permission you currently hold. Use `Authorization: Bearer &lt;key&gt;` instead of a session token.</CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Zapier integration" className="max-w-xs" />
            <Button disabled={!name.trim() || create.isPending} onClick={onCreate}>
              <KeyRound className="mr-1 h-4 w-4" /> Generate
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        {isLoading ? (
          <CardContent>
            <Skeleton className="h-40" />
          </CardContent>
        ) : !data?.data.length ? (
          <CardContent>
            <EmptyState icon={KeyRound} title="No API keys yet" description="Generate one above to let another system call the Logisaar CRM API." />
          </CardContent>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((k) => (
                <TableRow key={k.id}>
                  <TableCell>{k.name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{k.keyPrefix}…</TableCell>
                  <TableCell className="text-muted-foreground">{k.lastUsedAt ? formatDate(k.lastUsedAt) : 'Never'}</TableCell>
                  <TableCell>
                    {k.revokedAt ? <Badge variant="destructive">Revoked</Badge> : <Badge className="bg-emerald-600">Active</Badge>}
                  </TableCell>
                  <TableCell className="text-right">
                    {canManage && !k.revokedAt && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          if (!window.confirm(`Revoke "${k.name}"? Any integration using it will stop working immediately.`)) return;
                          revoke.mutate(k.id, { onSuccess: () => toast.success('Key revoked'), onError: (e) => toast.error(getErrorMessage(e)) });
                        }}
                      >
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
