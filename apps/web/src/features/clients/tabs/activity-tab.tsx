import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { Pagination } from '@/components/common/pagination';
import { formatDateTime, fullName } from '@/lib/format';
import { useTableState } from '@/lib/hooks';
import { useClientActivity } from '../api';

export function ActivityTab({ clientId }: { clientId: string }) {
  const table = useTableState();
  const { data, isLoading, error, refetch } = useClientActivity(clientId, table.params);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Activity</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-64" />
        ) : !data || data.data.length === 0 ? (
          <EmptyState title="No activity yet" description="Actions taken on this client will show up here." />
        ) : (
          <ol className="relative space-y-4 border-l pl-4">
            {data.data.map((entry) => (
              <li key={entry.id} className="relative">
                <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-primary" />
                <p className="text-sm">{entry.description ?? entry.action}</p>
                <p className="text-xs text-muted-foreground">
                  {fullName(entry.actor) || 'System'} &middot; {formatDateTime(entry.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        )}
        <Pagination meta={data?.meta} onPage={table.setPage} />
      </CardContent>
    </Card>
  );
}
