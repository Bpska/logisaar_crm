import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useClientServices, useRetainerUsage } from './api';

function RetainerBar({ clientServiceId, label }: { clientServiceId: string; label: string }) {
  const { data, isLoading } = useRetainerUsage(clientServiceId);
  if (isLoading || !data) return <Skeleton className="h-14" />;
  const over = data.percentUsed > 100;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className={cn('tabular-nums', over && 'text-destructive')}>
          {data.hoursUsed}h / {data.hoursIncluded}h
        </span>
      </div>
      <Progress value={Math.min(data.percentUsed, 100)} className={cn(over && '[&>div]:bg-destructive')} aria-label={`${label} retainer hours used`} />
      {!data.period && <p className="text-xs text-muted-foreground">No retainer period defined for the current month.</p>}
    </div>
  );
}

/** Retainer hours-used progress bar(s), one per active retainer client-service. */
export function RetainerUsageCard({ clientId }: { clientId: string }) {
  const { data, isLoading } = useClientServices(clientId);
  const retainers = (data?.data ?? []).filter((cs) => cs.billingType === 'retainer');

  if (isLoading) return <Skeleton className="h-24" />;
  if (retainers.length === 0) return null;

  return (
    <Card className="md:col-span-3">
      <CardHeader>
        <CardTitle>Retainer hours</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {retainers.map((cs) => (
          <RetainerBar key={cs.id} clientServiceId={cs.id} label={cs.service?.name ?? 'Retainer'} />
        ))}
      </CardContent>
    </Card>
  );
}
