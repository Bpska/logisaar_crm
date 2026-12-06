import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Link } from 'react-router-dom';
import { ErrorState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';
import { CustomFieldsEditor } from '@/features/custom-fields/custom-fields-editor';
import { RetainerUsageCard } from '@/features/services/retainer-usage-card';
import { TagChips } from '@/features/tags/tag-chips';
import { formatDate, formatINR, humanize, toNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useClientOverview } from '../api';

export function OverviewTab({ clientId }: { clientId: string }) {
  const { data, isLoading, error, refetch } = useClientOverview(clientId);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-64" />;
  const health = data.healthScore;
  const tone = health >= 75 ? 'text-success' : health >= 50 ? 'text-warning' : 'text-destructive';
  const balance = toNumber(data.outstandingBalance);

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card className="md:col-span-3">
        <CardHeader>
          <CardTitle className="text-sm text-muted-foreground">Tags</CardTitle>
        </CardHeader>
        <CardContent>
          <TagChips entityType="client" entityId={clientId} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm text-muted-foreground">Health score</CardTitle>
        </CardHeader>
        <CardContent>
          <p className={cn('text-4xl font-semibold', tone)}>{health}</p>
          <Progress value={health} className="mt-3" aria-label="Health score" />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm text-muted-foreground">Onboarding</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-4xl font-semibold">{data.onboarding.progressPercent}%</p>
          <Progress value={data.onboarding.progressPercent} className="mt-3" aria-label="Onboarding progress" />
          <p className="mt-2 text-xs text-muted-foreground">Stage: {humanize(data.onboarding.stage)}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm text-muted-foreground">Outstanding balance</CardTitle>
        </CardHeader>
        <CardContent>
          <p className={cn('text-3xl font-semibold', balance > 0 && 'text-destructive')}>{formatINR(data.outstandingBalance)}</p>
          {data.totalInvoiced !== undefined && <p className="mt-2 text-xs text-muted-foreground">Invoiced {formatINR(data.totalInvoiced)}</p>}
        </CardContent>
      </Card>
      <RetainerUsageCard clientId={clientId} />
      <Card className="md:col-span-3">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Client Works & Deliverables</CardTitle>
          <span className="text-xs text-muted-foreground">{data.projects.length} work{data.projects.length === 1 ? '' : 's'} registered</span>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.projects.length === 0 && (
            <p className="text-sm text-muted-foreground">No active client works yet. Switch to the Projects tab to schedule the first work.</p>
          )}
          {data.projects.map((p) => {
            const budgetVal = toNumber(p.budget);
            return (
              <div key={p.id} className="space-y-2 rounded-lg border p-3 hover:border-primary/40 transition-colors">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {p.code && <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{p.code}</span>}
                      <Link to={`/projects/${p.id}`} className="truncate font-semibold hover:text-primary hover:underline">
                        {p.name}
                      </Link>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {budgetVal > 0 && (
                      <span className="rounded bg-muted/70 px-2 py-0.5 font-semibold text-foreground">
                        {formatINR(budgetVal)}
                      </span>
                    )}
                    {p.isOverdue ? (
                      <span className="rounded bg-rose-500/10 px-2 py-0.5 font-bold text-rose-600 dark:text-rose-400">
                        ⚠️ Overdue by {Math.abs(p.daysRemaining ?? 0)}d
                      </span>
                    ) : p.status === 'completed' ? (
                      <span className="rounded bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                        ✅ Completed {p.daysTaken ? `in ${p.daysTaken}d` : ''}
                      </span>
                    ) : p.daysRemaining !== null && p.daysRemaining !== undefined ? (
                      <span className="rounded bg-primary/10 px-2 py-0.5 font-medium text-primary">
                        ⏳ {p.daysRemaining === 0 ? 'Due today' : `${p.daysRemaining}d left`}
                      </span>
                    ) : null}
                    <StatusBadge value={p.status} />
                    <span className="font-bold tabular-nums">{p.progressPercent}%</span>
                  </div>
                </div>
                <Progress value={p.progressPercent} className="h-1.5" aria-label={`${p.name} progress`} />
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{p.startDate ? `Started ${formatDate(p.startDate)}` : 'In progress'}</span>
                  <span>{p.dueDate ? `Due ${formatDate(p.dueDate)}` : 'No set deadline'}</span>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
      <div className="md:col-span-3">
        <CustomFieldsEditor entityType="client" entityId={clientId} />
      </div>
    </div>
  );
}
