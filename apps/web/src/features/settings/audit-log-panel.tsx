import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { UserAvatar } from '@/components/common/user-avatar';
import { listResource } from '@/lib/list';
import { formatDateTime, fullName, humanize } from '@/lib/format';

interface AuditLogRow {
  id: string;
  actor: { id: string; name: string; firstName: string; lastName: string; email: string; avatarUrl: string | null } | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
}

export function AuditLogPanel() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [q, setQ] = useState('');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['audit-logs', page, entityType, q],
    queryFn: () => listResource<AuditLogRow>('/audit-logs', { page, pageSize: 25, entityType: entityType || undefined, sort: '-createdAt' }),
  });

  const filtered = q ? data?.data.filter((r) => r.actor?.name.toLowerCase().includes(q.toLowerCase()) || r.action.toLowerCase().includes(q.toLowerCase())) : data?.data;

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <Card className="max-w-4xl">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by actor or action…" className="h-8 max-w-[220px]" />
        <Input value={entityType} onChange={(e) => setEntityType(e.target.value)} placeholder="Entity type (e.g. client)" className="h-8 max-w-[180px]" />
        {data && (
          <p className="ml-auto text-xs text-muted-foreground">
            {data.meta.total} entr{data.meta.total === 1 ? 'y' : 'ies'}
          </p>
        )}
      </div>
      {isLoading ? (
        <div className="p-4">
          <Skeleton className="h-40" />
        </div>
      ) : !filtered?.length ? (
        <div className="p-4">
          <EmptyState icon={History} title="No audit entries" description="Every create, update and delete across the CRM is recorded here." />
        </div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Actor</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead>When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    {row.actor ? (
                      <div className="flex items-center gap-2">
                        <UserAvatar user={row.actor} className="h-6 w-6" />
                        <span className="text-sm">{fullName(row.actor)}</span>
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">System</span>
                    )}
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.action}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {row.entityType ? `${humanize(row.entityType)}${row.entityId ? ` #${row.entityId.slice(0, 8)}` : ''}` : '—'}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{formatDateTime(row.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-end gap-2 border-t p-3">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="text-xs text-muted-foreground">
              Page {data?.meta.page} of {Math.max(1, data?.meta.totalPages ?? 1)}
            </span>
            <Button size="sm" variant="outline" disabled={!data || page >= data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
