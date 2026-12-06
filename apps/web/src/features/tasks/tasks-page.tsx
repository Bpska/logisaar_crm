import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TASK_PRIORITIES, TASK_STATUSES } from '@logisaar/shared-types';
import { Checkbox } from '@/components/ui/checkbox';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FilterSelect } from '@/components/common/filter-select';
import { PageHeader } from '@/components/common/page-header';
import { Pagination } from '@/components/common/pagination';
import { StatusBadge } from '@/components/common/status-badge';
import { useSaveTask, useTasks } from '@/features/projects/api';
import { formatDate, isOverdue } from '@/lib/format';
import { useTableState } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/api';

function DoneToggle({ id, done }: { id: string; done: boolean }) {
  const save = useSaveTask(id);
  return (
    <Checkbox
      checked={done}
      aria-label={done ? 'Mark as to do' : 'Mark as done'}
      onCheckedChange={(c) => save.mutate({ status: c ? 'done' : 'todo' }, { onError: (e) => toast.error(getErrorMessage(e)) })}
    />
  );
}

export default function TasksPage() {
  const userId = useAuthStore((s) => s.user?.id);
  const [mineOnly, setMineOnly] = useState(true);
  const table = useTableState(['status', 'priority'], { sort: 'dueDate', pageSize: 25 });
  const { data, isLoading, error, refetch } = useTasks({ ...table.params, assigneeId: mineOnly ? userId : undefined });

  return (
    <div>
      <PageHeader title={mineOnly ? 'My tasks' : 'All tasks'} description="Everything assigned to you across projects." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Scope">
          <button type="button" aria-pressed={mineOnly} className={cn('rounded px-3 py-1 text-sm', mineOnly && 'bg-secondary font-medium')} onClick={() => setMineOnly(true)}>
            Mine
          </button>
          <button type="button" aria-pressed={!mineOnly} className={cn('rounded px-3 py-1 text-sm', !mineOnly && 'bg-secondary font-medium')} onClick={() => setMineOnly(false)}>
            Everyone
          </button>
        </div>
        <FilterSelect label="Status" value={table.filters.status} options={TASK_STATUSES} onChange={(v) => table.setFilter('status', v)} />
        <FilterSelect label="Priority" value={table.filters.priority} options={TASK_PRIORITIES} onChange={(v) => table.setFilter('priority', v)} />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-64" />
      ) : !data?.data.length ? (
        <EmptyState title="No tasks match" description="Adjust the filters or enjoy the free time." />
      ) : (
        <Card>
          <ul className="divide-y">
            {data.data.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <DoneToggle id={t.id} done={t.status === 'done'} />
                <div className="min-w-0 flex-1">
                  <p className={cn('truncate font-medium', t.status === 'done' && 'text-muted-foreground line-through')}>{t.title}</p>
                  {t.project && (
                    <Link to={`/projects/${t.project.id}`} className="text-xs text-muted-foreground hover:underline">
                      {t.project.name}
                    </Link>
                  )}
                </div>
                <StatusBadge value={t.priority} />
                <StatusBadge value={t.status} />
                <span className={cn('w-20 text-right text-xs', isOverdue(t.dueDate) && t.status !== 'done' ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                  {formatDate(t.dueDate, 'dd MMM')}
                </span>
              </li>
            ))}
          </ul>
          <Pagination meta={data.meta} onPage={table.setPage} />
        </Card>
      )}
    </div>
  );
}
