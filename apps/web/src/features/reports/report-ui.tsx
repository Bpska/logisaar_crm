import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { formatDate } from '@/lib/format';
import type { ReportRange, ReportRangeParams } from './types';

/** Same look as the existing reports-page charts. */
export const tooltipStyle = {
  backgroundColor: 'hsl(var(--popover))',
  border: '1px solid hsl(var(--border))',
  borderRadius: 8,
  fontSize: 12,
  color: 'hsl(var(--popover-foreground))',
};

export const CHART_COLORS = ['#4f46e5', '#7c3aed', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#64748b', '#14b8a6', '#f97316'];
export const PRIMARY = '#4f46e5';
export const PRIMARY_LIGHT = '#a5b4fc';

export const axisProps = { tickLine: false, axisLine: false, tick: { fontSize: 12 } } as const;

export const selectClass =
  'h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

export const formatPercent = (v: number | null | undefined): string => (v === null || v === undefined ? '-' : `${Math.round(v * 10) / 10}%`);

/** 135 -> "2h 15m". */
export function formatMinutes(v: number | null | undefined): string {
  if (v === null || v === undefined) return '-';
  const m = Math.round(v);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

export const userLabel = (u: { name?: string; firstName: string; lastName?: string | null } | null | undefined): string =>
  u ? u.name || `${u.firstName} ${u.lastName ?? ''}`.trim() : 'Unassigned';

/** `yyyy-mm-dd` (local) -> ISO at local start / end of that day. */
export const startOfDayIso = (d: string) => new Date(`${d}T00:00:00`).toISOString();
export const endOfDayIso = (d: string) => new Date(`${d}T23:59:59.999`).toISOString();

/**
 * from/to date range kept in the URL (`?from=yyyy-mm-dd&to=yyyy-mm-dd`) so it survives switching
 * report tabs. Empty = the endpoint's own default window.
 */
export function useReportRange() {
  const [sp, setSp] = useSearchParams();
  const from = sp.get('from') ?? '';
  const to = sp.get('to') ?? '';
  const params = useMemo<ReportRangeParams>(() => ({ from: from ? startOfDayIso(from) : undefined, to: to ? endOfDayIso(to) : undefined }), [from, to]);
  const setRange = (next: { from: string; to: string }) =>
    setSp(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const k of ['from', 'to'] as const) {
          if (next[k]) p.set(k, next[k]);
          else p.delete(k);
        }
        return p;
      },
      { replace: true },
    );
  return { from, to, params, setRange };
}

export function DateRangeFilter({ defaultHint, children }: { defaultHint?: string; children?: ReactNode }) {
  const { from, to, setRange } = useReportRange();
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="space-y-1">
        <Label htmlFor="report-from" className="text-xs">
          From
        </Label>
        <Input id="report-from" type="date" className="w-40" value={from} max={to || undefined} onChange={(e) => setRange({ from: e.target.value, to })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="report-to" className="text-xs">
          To
        </Label>
        <Input id="report-to" type="date" className="w-40" value={to} min={from || undefined} onChange={(e) => setRange({ from, to: e.target.value })} />
      </div>
      {children}
      {(from || to) && (
        <Button variant="ghost" size="sm" onClick={() => setRange({ from: '', to: '' })}>
          Reset
        </Button>
      )}
      {!from && !to && defaultHint && <p className="pb-2 text-xs text-muted-foreground">{defaultHint}</p>}
    </div>
  );
}

export function RangeCaption({ range }: { range: ReportRange | null | undefined }) {
  return <span>{range ? `${formatDate(range.from)} – ${formatDate(range.to)}` : 'Lifetime'}</span>;
}

export function ReportSection({
  title,
  description,
  filters,
  children,
}: {
  title: string;
  description: ReactNode;
  filters?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {filters}
      </div>
      {children}
    </section>
  );
}

/** Loading / error / empty switch shared by the analytics pages. */
export function ReportState<T>({
  query,
  isEmpty,
  emptyTitle = 'No data for this period',
  emptyDescription = 'Try widening the date range.',
  children,
}: {
  query: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown };
  isEmpty: (data: T) => boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: (data: T) => ReactNode;
}) {
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isLoading || !query.data) return <Skeleton className="h-96" />;
  if (isEmpty(query.data)) return <EmptyState title={emptyTitle} description={emptyDescription} />;
  return <>{children(query.data)}</>;
}

export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 truncate text-xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">{children}</div>;
}
