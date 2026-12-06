import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { PROJECT_STATUSES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FilterSelect } from '@/components/common/filter-select';
import { PageHeader } from '@/components/common/page-header';
import { Pagination } from '@/components/common/pagination';
import { StatusBadge } from '@/components/common/status-badge';
import { formatDate } from '@/lib/format';
import { useDebounce, useTableState } from '@/lib/hooks';
import { Can } from '@/lib/permissions';
import { useProjects } from './api';
import { ProjectFormDialog } from './project-form-dialog';

export default function ProjectsPage() {
  const table = useTableState(['status', 'clientId']);
  const [search, setSearch] = useState(table.q);
  const dSearch = useDebounce(search, 300);
  const { setSearch: applySearch } = table;
  useEffect(() => {
    if (dSearch !== table.q) applySearch(dSearch);
  }, [dSearch]);
  const { data, isLoading, error, refetch } = useProjects({ ...table.params, pageSize: 12 });
  const [open, setOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Delivery work across all clients."
        actions={
          <Can permission="projects:write">
            <Button onClick={() => setOpen(true)}>
              <Plus /> New project
            </Button>
          </Can>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search projects..." value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search projects" />
        </div>
        <FilterSelect label="Status" value={table.filters.status} options={PROJECT_STATUSES} onChange={(v) => table.setFilter('status', v)} />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : !data?.data.length ? (
        <EmptyState title="No projects found" description="Create a project to start tracking delivery." />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data.data.map((p) => (
              <Card key={p.id} className="transition-shadow hover:shadow-md">
                <CardContent className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link to={`/projects/${p.id}`} className="block truncate font-semibold hover:underline">
                        {p.name}
                      </Link>
                      <p className="truncate text-sm text-muted-foreground">{p.client?.name ?? '-'}</p>
                    </div>
                    <StatusBadge value={p.status} />
                  </div>
                  <Progress value={p.progressPercent} aria-label={`${p.name} progress`} />
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{p.progressPercent}%</span>
                    <span>Due {formatDate(p.dueDate)}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="mt-4 rounded-xl border bg-card">
            <Pagination meta={data.meta} onPage={table.setPage} />
          </div>
        </>
      )}
      <ProjectFormDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
