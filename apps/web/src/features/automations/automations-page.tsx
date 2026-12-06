import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { TableSkeleton } from '@/components/common/table-skeleton';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, humanize } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useAutomations, useDeleteAutomation, useUpdateAutomation } from './api';

export default function AutomationsPage() {
  const { data, isLoading, error, refetch } = useAutomations();
  const update = useUpdateAutomation();
  const del = useDeleteAutomation();
  const can = useCan();
  const canWrite = can('automations:write');
  const navigate = useNavigate();
  const [toDelete, setToDelete] = useState<string | null>(null);

  return (
    <div>
      <PageHeader
        title="Automations"
        description="No-code trigger → conditions → actions rules: lead welcome emails, overdue nudges, deal-won cascades and more."
        actions={
          canWrite && (
            <Button asChild>
              <Link to="/automations/new">
                <Plus className="mr-1 h-4 w-4" /> New automation
              </Link>
            </Button>
          )
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <TableSkeleton />
      ) : !data?.data.length ? (
        <EmptyState icon={Zap} title="No automations yet" description="Create one from a trigger like “lead created” or “invoice overdue”." />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Trigger</TableHead>
                <TableHead>Actions</TableHead>
                <TableHead className="text-right">Runs</TableHead>
                <TableHead>Last run</TableHead>
                <TableHead>Active</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.data.map((a) => (
                <TableRow key={a.id} className="cursor-pointer" onClick={() => navigate(`/automations/${a.id}`)}>
                  <TableCell>
                    <p className="font-medium">{a.name}</p>
                    {a.description && <p className="max-w-xs truncate text-xs text-muted-foreground">{a.description}</p>}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{humanize(a.trigger)}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{a.actions.map((act) => humanize(act.type)).join(', ')}</TableCell>
                  <TableCell className="text-right tabular-nums">{a.runCount}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">{a.lastRunAt ? formatDateTime(a.lastRunAt) : '—'}</TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={a.isActive}
                      disabled={!canWrite || update.isPending}
                      onCheckedChange={(checked) =>
                        update.mutate(
                          { id: a.id, dto: { isActive: checked === true } },
                          { onError: (e) => toast.error(getErrorMessage(e)) },
                        )
                      }
                      aria-label={`${a.isActive ? 'Deactivate' : 'Activate'} ${a.name}`}
                    />
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    {canWrite && (
                      <Button variant="ghost" size="sm" onClick={() => setToDelete(a.id)}>
                        Delete
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <ConfirmDialog
            open={!!toDelete}
            onOpenChange={(open) => !open && setToDelete(null)}
            title="Delete this automation?"
            description="It will stop running. Past run history is kept for audit."
            confirmLabel="Delete"
            onConfirm={() => {
              if (!toDelete) return;
              del.mutate(toDelete, { onSuccess: () => toast.success('Automation deleted'), onError: (e) => toast.error(getErrorMessage(e)) });
              setToDelete(null);
            }}
          />
        </>
      )}
    </div>
  );
}
