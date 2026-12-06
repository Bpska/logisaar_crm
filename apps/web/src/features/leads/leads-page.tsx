import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, KanbanSquare, MoreHorizontal, Plus, Search, Table2 } from 'lucide-react';
import { toast } from 'sonner';
import { LEAD_SOURCES, LEAD_STATUSES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FilterSelect } from '@/components/common/filter-select';
import { PageHeader } from '@/components/common/page-header';
import { Pagination } from '@/components/common/pagination';
import { SortableHead } from '@/components/common/sortable-head';
import { StatusBadge } from '@/components/common/status-badge';
import { TableSkeleton } from '@/components/common/table-skeleton';
import { useUsers } from '@/features/users/api';
import { getErrorMessage } from '@/lib/api';
import { formatDate, fullName, humanize } from '@/lib/format';
import { useDebounce, useTableState } from '@/lib/hooks';
import { Can } from '@/lib/permissions';
import { usePersistedState } from '@/lib/use-persisted-state';
import type { Lead } from '@/types';
import { useDeleteLead, useLeads } from './api';
import { LeadFormSheet } from './lead-form-sheet';
import { LeadKanban } from './lead-kanban';
import { useEffect } from 'react';

export default function LeadsPage() {
  const table = useTableState(['status', 'source', 'ownerId']);
  const [view, setView] = usePersistedState<'table' | 'board'>('logisaar-leads-view', 'table');
  const [search, setSearch] = useState(table.q);
  const dSearch = useDebounce(search, 300);
  const { setSearch: applySearch } = table;
  useEffect(() => {
    if (dSearch !== table.q) applySearch(dSearch);
  }, [dSearch]);

  const params = view === 'board' ? { ...table.params, page: 1, pageSize: 100 } : table.params;
  const { data, isLoading, error, refetch } = useLeads(params);
  const users = useUsers();
  const del = useDeleteLead();
  const [editing, setEditing] = useState<Lead | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Lead | null>(null);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Leads"
        description="Track prospects from first touch to won deal."
        actions={
          <>
            <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="View">
              <Button variant={view === 'table' ? 'secondary' : 'ghost'} size="sm" onClick={() => setView('table')} aria-pressed={view === 'table'}>
                <Table2 /> Table
              </Button>
              <Button variant={view === 'board' ? 'secondary' : 'ghost'} size="sm" onClick={() => setView('board')} aria-pressed={view === 'board'}>
                <KanbanSquare /> Board
              </Button>
            </div>
            <Can permission="leads:write">
              <Button onClick={openNew}>
                <Plus /> New lead
              </Button>
            </Can>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search leads..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search leads" />
        </div>
        <FilterSelect label="Status" value={table.filters.status} options={LEAD_STATUSES} onChange={(v) => table.setFilter('status', v)} />
        <FilterSelect label="Source" value={table.filters.source} options={LEAD_SOURCES} onChange={(v) => table.setFilter('source', v)} />
        <FilterSelect
          label="Owner"
          value={table.filters.ownerId}
          options={(users.data?.data ?? []).map((u) => ({ value: u.id, label: fullName(u) }))}
          onChange={(v) => table.setFilter('ownerId', v)}
        />
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : view === 'board' ? (
        isLoading ? <TableLoading /> : <LeadKanban leads={data?.data ?? []} />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <SortableHead field="name" sort={table.sort} onSort={table.toggleSort}>Name</SortableHead>
                <TableHead>Company</TableHead>
                <SortableHead field="status" sort={table.sort} onSort={table.toggleSort}>Status</SortableHead>
                <SortableHead field="source" sort={table.sort} onSort={table.toggleSort}>Source</SortableHead>
                <SortableHead field="score" sort={table.sort} onSort={table.toggleSort}>Score</SortableHead>
                <TableHead>Owner</TableHead>
                <SortableHead field="createdAt" sort={table.sort} onSort={table.toggleSort}>Created</SortableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableSkeleton cols={8} />}
              {data?.data.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <Link to={`/leads/${l.id}`} className="font-medium hover:underline">
                      {l.name}
                    </Link>
                    {l.email && <p className="text-xs text-muted-foreground">{l.email}</p>}
                    {l.convertedClientId && (
                      <Link
                        to={`/clients/${l.convertedClientId}`}
                        className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                      >
                        <CheckCircle2 className="h-3 w-3" /> Client Active →
                      </Link>
                    )}
                  </TableCell>
                  <TableCell>{l.companyName ?? '-'}</TableCell>
                  <TableCell>
                    <StatusBadge value={l.status} />
                  </TableCell>
                  <TableCell>{humanize(l.source)}</TableCell>
                  <TableCell>{l.score}</TableCell>
                  <TableCell>{l.owner ? fullName(l.owner) : <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                  <TableCell className="text-muted-foreground">{formatDate(l.createdAt)}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${l.name}`}>
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/leads/${l.id}`}>Open Lead</Link>
                        </DropdownMenuItem>
                        {l.convertedClientId ? (
                          <DropdownMenuItem asChild>
                            <Link to={`/clients/${l.convertedClientId}`} className="font-medium text-primary">
                              Go to Client Profile
                            </Link>
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem asChild>
                            <Link to={`/leads/${l.id}`} className="font-medium text-primary">
                              Convert to Client...
                            </Link>
                          </DropdownMenuItem>
                        )}
                        <Can permission="leads:write">
                          <DropdownMenuItem
                            onClick={() => {
                              setEditing(l);
                              setFormOpen(true);
                            }}
                          >
                            Edit
                          </DropdownMenuItem>
                        </Can>
                        <Can permission="leads:delete">
                          <DropdownMenuItem className="text-destructive" onClick={() => setDeleting(l)}>
                            Delete
                          </DropdownMenuItem>
                        </Can>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!isLoading && data?.data.length === 0 && (
            <div className="p-6">
              <EmptyState title="No leads found" description="Try adjusting filters or add a new lead." />
            </div>
          )}
          <Pagination meta={data?.meta} onPage={table.setPage} />
        </Card>
      )}

      <LeadFormSheet open={formOpen} onOpenChange={setFormOpen} lead={editing} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete lead?"
        description={`"${deleting?.name}" will be removed from your pipeline.`}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Lead deleted');
              setDeleting(null);
            },
            onError: (e) => toast.error(getErrorMessage(e)),
          })
        }
      />
    </div>
  );
}

function TableLoading() {
  return <div className="h-64 animate-pulse rounded-xl bg-muted" />;
}
