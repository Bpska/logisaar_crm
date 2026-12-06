import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { TableSkeleton } from '@/components/common/table-skeleton';
import { formatDate, formatINR, humanize } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useProposals } from './api';
import type { ProposalStatus } from './types';

const STATUSES: ProposalStatus[] = ['draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired'];

export default function ProposalsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string>('all');
  const [page, setPage] = useState(1);
  const { data, isLoading, error, refetch } = useProposals({ q: q || undefined, status: status === 'all' ? undefined : status, page, pageSize: 20 });
  const can = useCan();
  const navigate = useNavigate();

  return (
    <div>
      <PageHeader
        title="Proposals"
        description="GST-ready proposals with share links, view tracking and e-accept."
        actions={
          can('proposals:write') && (
            <Button asChild>
              <Link to="/proposals/new">
                <Plus className="mr-1 h-4 w-4" /> New proposal
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <Input placeholder="Search number or title" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="w-64" aria-label="Search proposals" />
        <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-40" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {humanize(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <TableSkeleton />
      ) : !data?.data.length ? (
        <EmptyState title="No proposals yet" />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Client / lead</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((p) => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => navigate(`/proposals/${p.id}`)}>
                  <TableCell className="font-medium">{p.number}</TableCell>
                  <TableCell>{p.title}</TableCell>
                  <TableCell>{p.client?.name ?? p.lead?.name ?? '-'}</TableCell>
                  <TableCell>
                    <StatusBadge value={p.status} />
                  </TableCell>
                  <TableCell className="text-right">{p.shareViewCount}</TableCell>
                  <TableCell>{formatDate(p.sentAt)}</TableCell>
                  <TableCell className="text-right">{formatINR(p.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {data.meta.totalPages > 1 && (
            <div className="mt-3 flex justify-end gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= data.meta.totalPages} onClick={() => setPage((n) => n + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
