import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { CLIENT_STATUSES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FilterSelect } from '@/components/common/filter-select';
import { PageHeader } from '@/components/common/page-header';
import { Pagination } from '@/components/common/pagination';
import { SortableHead } from '@/components/common/sortable-head';
import { StatusBadge } from '@/components/common/status-badge';
import { TableSkeleton } from '@/components/common/table-skeleton';
import { SavedFilterMenu } from '@/features/saved-filters/saved-filter-menu';
import { fullName, humanize } from '@/lib/format';
import { useDebounce, useTableState } from '@/lib/hooks';
import { Can } from '@/lib/permissions';
import { useClients } from './api';
import { BulkActionsToolbar } from './bulk-actions-toolbar';
import { ClientFormSheet } from './client-form-sheet';

export function HealthBadge({ score }: { score: number }) {
  const tone = score >= 75 ? 'bg-success' : score >= 50 ? 'bg-warning' : 'bg-destructive';
  return (
    <div className="flex items-center gap-2">
      <span className={`h-2 w-2 rounded-full ${tone}`} />
      <span className="text-sm">{score}</span>
    </div>
  );
}

export default function ClientsPage() {
  const table = useTableState(['status']);
  const [, setSp] = useSearchParams();
  const [search, setSearch] = useState(table.q);
  const dSearch = useDebounce(search, 300);
  const { setSearch: applySearch } = table;
  useEffect(() => {
    if (dSearch !== table.q) applySearch(dSearch);
  }, [dSearch]);
  const { data, isLoading, error, refetch } = useClients(table.params);
  const [formOpen, setFormOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  const applySavedFilter = (query: Record<string, unknown>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '') continue;
      next.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    setSp(next, { replace: true });
    setSelected([]);
  };

  const toggleOne = (id: string, checked: boolean) => setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  const allOnPageSelected = (data?.data.length ?? 0) > 0 && data!.data.every((c) => selected.includes(c.id));
  const toggleAll = (checked: boolean) => {
    const ids = data?.data.map((c) => c.id) ?? [];
    setSelected((prev) => (checked ? [...new Set([...prev, ...ids])] : prev.filter((id) => !ids.includes(id))));
  };

  return (
    <div>
      <PageHeader
        title="Clients"
        description="Everyone you're delivering for."
        actions={
          <Can permission="clients:write">
            <Button onClick={() => setFormOpen(true)}>
              <Plus /> New client
            </Button>
          </Can>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search clients..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search clients" />
        </div>
        <FilterSelect label="Status" value={table.filters.status} options={CLIENT_STATUSES} onChange={(v) => table.setFilter('status', v)} />
        <SavedFilterMenu resource="clients" currentQuery={{ q: table.q, sort: table.sort, ...table.filters }} onApply={applySavedFilter} />
      </div>
      <BulkActionsToolbar selectedIds={selected} onDone={() => setSelected([])} />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox checked={allOnPageSelected} onCheckedChange={(c) => toggleAll(Boolean(c))} aria-label="Select all on page" />
                </TableHead>
                <SortableHead field="name" sort={table.sort} onSort={table.toggleSort}>Client</SortableHead>
                <SortableHead field="status" sort={table.sort} onSort={table.toggleSort}>Status</SortableHead>
                <TableHead>Onboarding</TableHead>
                <SortableHead field="healthScore" sort={table.sort} onSort={table.toggleSort}>Health</SortableHead>
                <TableHead>Account manager</TableHead>
                <SortableHead field="createdAt" sort={table.sort} onSort={table.toggleSort}>Since</SortableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableSkeleton cols={7} />}
              {data?.data.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Checkbox checked={selected.includes(c.id)} onCheckedChange={(checked) => toggleOne(c.id, Boolean(checked))} aria-label={`Select ${c.name}`} />
                  </TableCell>
                  <TableCell>
                    <Link to={`/clients/${c.id}`} className="font-medium hover:underline">
                      {c.name}
                    </Link>
                    {c.industry && <p className="text-xs text-muted-foreground">{c.industry}</p>}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={c.status} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{humanize(c.onboardingStage)}</TableCell>
                  <TableCell>
                    <HealthBadge score={c.healthScore} />
                  </TableCell>
                  <TableCell>{fullName(c.accountManager)}</TableCell>
                  <TableCell className="text-muted-foreground">{new Date(c.createdAt).toLocaleDateString('en-IN')}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!isLoading && data?.data.length === 0 && (
            <div className="p-6">
              <EmptyState title="No clients yet" description="Convert a lead or create a client to get started." />
            </div>
          )}
          <Pagination meta={data?.meta} onPage={table.setPage} />
        </Card>
      )}
      <ClientFormSheet open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}

