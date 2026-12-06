import { Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { getErrorMessage } from '@/lib/api';
import { formatDate, humanize } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { useChecklist, useCreateOnboardingPublicLink, useToggleOnboardingItem } from '../api';

export function OnboardingTab({ clientId }: { clientId: string }) {
  const { data, isLoading, error, refetch } = useChecklist(clientId);
  const toggle = useToggleOnboardingItem(clientId);
  const createLink = useCreateOnboardingPublicLink(clientId);
  const can = useCan();
  const canWrite = can('onboarding:write');

  const copyLink = async () => {
    try {
      const link = await createLink.mutateAsync();
      await navigator.clipboard.writeText(link.url);
      toast.success('Submission link copied — valid for 7 days');
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-64" />;
  if (!data || data.items.length === 0) return <EmptyState title="No onboarding checklist" description="A checklist is created when a lead is converted." />;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Onboarding checklist</CardTitle>
          <div className="flex items-center gap-3">
            {canWrite && (
              <Button variant="outline" size="sm" onClick={copyLink} disabled={createLink.isPending}>
                <Link2 /> Copy client submission link
              </Button>
            )}
            <span className="text-sm text-muted-foreground">{humanize(data.stage)}</span>
          </div>
        </div>
        <Progress value={data.progressPercent} aria-label="Onboarding progress" />
        <p className="text-xs text-muted-foreground">{data.progressPercent}% complete</p>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {data.items.map((item) => {
            const done = item.status === 'completed';
            return (
              <li key={item.id} className="flex items-center gap-3 py-3">
                <Checkbox
                  id={`ob-${item.id}`}
                  checked={done}
                  disabled={!canWrite}
                  onCheckedChange={(c) =>
                    toggle.mutate({ id: item.id, status: c ? 'completed' : 'pending' }, { onError: (e) => toast.error(getErrorMessage(e)) })
                  }
                />
                <label htmlFor={`ob-${item.id}`} className={cn('flex-1 text-sm', done && 'text-muted-foreground line-through')}>
                  {item.title}
                </label>
                <span className="text-xs text-muted-foreground">{done ? `Done ${formatDate(item.completedAt)}` : item.dueDate ? `Due ${formatDate(item.dueDate)}` : ''}</span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
