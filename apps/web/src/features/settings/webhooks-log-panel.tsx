import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Webhook } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { listResource } from '@/lib/list';
import { formatDateTime, humanize } from '@/lib/format';

interface WebhookLogRow {
  id: string;
  provider: string;
  eventId: string;
  eventType: string | null;
  status: string;
  attempts: number;
  signatureValid: boolean | null;
  error: string | null;
  createdAt: string;
}

const STATUS_VARIANT: Record<string, 'secondary' | 'destructive' | 'default'> = {
  processed: 'default',
  received: 'secondary',
  processing: 'secondary',
  failed: 'destructive',
  ignored: 'secondary',
};

export function WebhooksLogPanel() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string>('');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['webhooks-log', page, status],
    queryFn: () => listResource<WebhookLogRow>('/webhooks-log', { page, pageSize: 20, status: status || undefined }),
  });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <Card className="max-w-4xl">
      <div className="flex items-center justify-between border-b p-3">
        <Select value={status || 'all'} onValueChange={(v) => setStatus(v === 'all' ? '' : v)}>
          <SelectTrigger className="h-8 w-40">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {['received', 'processing', 'processed', 'failed', 'ignored'].map((s) => (
              <SelectItem key={s} value={s}>
                {humanize(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {data && (
          <p className="text-xs text-muted-foreground">
            {data.meta.total} event{data.meta.total === 1 ? '' : 's'}
          </p>
        )}
      </div>
      {isLoading ? (
        <div className="p-4">
          <Skeleton className="h-40" />
        </div>
      ) : !data?.data.length ? (
        <div className="p-4">
          <EmptyState icon={Webhook} title="No webhook events" description="Inbound lead, WhatsApp and Razorpay webhooks will show up here." />
        </div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Provider</TableHead>
                <TableHead>Event</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Attempts</TableHead>
                <TableHead>Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((row) => (
                <TableRow key={row.id} title={row.error ?? undefined}>
                  <TableCell>{humanize(row.provider)}</TableCell>
                  <TableCell className="text-muted-foreground">{row.eventType ?? row.eventId}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[row.status] ?? 'secondary'}>{humanize(row.status)}</Badge>
                  </TableCell>
                  <TableCell>{row.attempts}</TableCell>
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
              Page {data.meta.page} of {Math.max(1, data.meta.totalPages)}
            </span>
            <Button size="sm" variant="outline" disabled={page >= data.meta.totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
