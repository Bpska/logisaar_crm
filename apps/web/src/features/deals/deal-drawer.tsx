import { Link } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/common/status-badge';
import { fullName, formatDate, formatINR, humanize } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useProposals } from '@/features/proposals/api';
import { useDeal } from './api';
import { weightedValue } from './kanban';

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

/** Side drawer: deal facts, weighted value and its proposals. */
export function DealDrawer({ dealId, onClose }: { dealId: string | null; onClose: () => void }) {
  const { data: deal, isLoading } = useDeal(dealId ?? undefined);
  const proposals = useProposals({ dealId: dealId ?? undefined, pageSize: 20 }, !!dealId);
  const can = useCan();
  return (
    <Sheet open={!!dealId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-md">
        {isLoading || !deal ? (
          <Skeleton className="mt-8 h-64" />
        ) : (
          <div className="space-y-5">
            <SheetHeader>
              <SheetTitle>{deal.title}</SheetTitle>
              <SheetDescription className="flex items-center gap-2">
                <StatusBadge value={deal.status ?? 'open'} /> {deal.stage?.name}
              </SheetDescription>
            </SheetHeader>
            <div className="divide-y rounded-lg border px-3">
              <Row label="Value">{formatINR(deal.valueInr)}</Row>
              <Row label="Probability">{deal.probability ?? 0}%</Row>
              <Row label="Weighted value">{formatINR(weightedValue(deal))}</Row>
              <Row label="Expected close">{formatDate(deal.expectedClose)}</Row>
              <Row label="Owner">{fullName(deal.owner)}</Row>
              <Row label="Client / lead">{deal.client?.name ?? deal.lead?.name ?? '-'}</Row>
              {deal.serviceType && <Row label="Service">{humanize(deal.serviceType)}</Row>}
              {deal.lostReason && <Row label="Lost reason">{deal.lostReason}</Row>}
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Proposals</h3>
                {can('proposals:write') && (
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/proposals/new?dealId=${deal.id}`}>
                      <FilePlus2 className="mr-1 h-4 w-4" /> New proposal
                    </Link>
                  </Button>
                )}
              </div>
              {proposals.data?.data.length ? (
                <ul className="space-y-2">
                  {proposals.data.data.map((p) => (
                    <li key={p.id}>
                      <Link to={`/proposals/${p.id}`} className="flex items-center justify-between rounded-md border p-2 text-sm hover:bg-accent">
                        <span>
                          <span className="font-medium">{p.number}</span> <span className="text-muted-foreground">{p.title}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          {formatINR(p.total)} <StatusBadge value={p.status} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No proposals yet.</p>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
