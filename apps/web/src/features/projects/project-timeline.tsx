import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/empty-state';
import { formatDate } from '@/lib/format';
import { useGantt, useProjectCalendar } from './api';

/** Lightweight CSS-grid Gantt: each row is a task/milestone bar positioned within the project's date span. No charting library needed. */
export function GanttView({ projectId }: { projectId: string }) {
  const { data, isLoading, error, refetch } = useGantt(projectId);
  const bounds = useMemo(() => {
    if (!data) return null;
    const dates: number[] = [];
    for (const t of data.tasks) {
      if (t.startDate) dates.push(new Date(t.startDate).getTime());
      if (t.dueDate) dates.push(new Date(t.dueDate).getTime());
    }
    for (const m of data.milestones) if (m.dueDate) dates.push(new Date(m.dueDate).getTime());
    if (dates.length === 0) return null;
    const min = Math.min(...dates);
    const max = Math.max(...dates);
    return { min, max: max > min ? max : min + 7 * 86_400_000 };
  }, [data]);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-64" />;
  if (data.tasks.length === 0 && data.milestones.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No dated tasks or milestones to plot yet.</p>;
  }

  const span = bounds ? bounds.max - bounds.min : 1;
  const barStyle = (start?: string | null, due?: string | null) => {
    if (!bounds) return { left: '0%', width: '100%' };
    const s = start ? new Date(start).getTime() : bounds.min;
    const e = due ? new Date(due).getTime() : s;
    const left = ((Math.max(s, bounds.min) - bounds.min) / span) * 100;
    const width = Math.max(((Math.max(e, s) - Math.max(s, bounds.min)) / span) * 100, 1.5);
    return { left: `${left}%`, width: `${width}%` };
  };

  return (
    <div className="space-y-4" data-testid="gantt-view">
      {bounds && (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{formatDate(new Date(bounds.min).toISOString())}</span>
          <span>{formatDate(new Date(bounds.max).toISOString())}</span>
        </div>
      )}
      <div className="space-y-2">
        {data.tasks.map((t) => (
          <div key={t.id} className="grid grid-cols-[1fr_3fr] items-center gap-3 text-sm">
            <p className="truncate" title={t.title}>
              {t.title}
            </p>
            <div className="relative h-5 rounded bg-muted">
              <div
                className={`absolute top-0 h-5 rounded ${t.status === 'done' ? 'bg-success' : t.dependsOn.length > 0 ? 'bg-warning' : 'bg-primary'}`}
                style={barStyle(t.startDate, t.dueDate)}
                title={`${t.title}: ${formatDate(t.startDate)} - ${formatDate(t.dueDate)}`}
              />
            </div>
          </div>
        ))}
        {data.milestones.map((m) => (
          <div key={m.id} className="grid grid-cols-[1fr_3fr] items-center gap-3 text-sm">
            <p className="truncate font-medium" title={m.name}>
              {m.name} <span className="text-xs text-muted-foreground">(milestone)</span>
            </p>
            <div className="relative h-5">
              <div
                className="absolute top-0 h-5 w-2.5 -translate-x-1/2 rotate-45 bg-secondary-foreground/70"
                style={{ left: barStyle(m.dueDate, m.dueDate).left }}
                title={`${m.name}: ${formatDate(m.dueDate)}`}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Simple month grid showing tasks/milestones due that day. */
export function CalendarView({ projectId }: { projectId: string }) {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const { data, isLoading, error, refetch } = useProjectCalendar(projectId, month);

  const shiftMonth = (delta: number) => {
    const [y = new Date().getFullYear(), m = 1] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(d.toISOString().slice(0, 7));
  };

  const grid = useMemo(() => {
    const [y = new Date().getFullYear(), m = 1] = month.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const daysInMonth = new Date(y, m, 0).getDate();
    const startOffset = first.getDay();
    const byDay = new Map<number, { title: string; type: string }[]>();
    for (const item of data?.items ?? []) {
      const d = new Date(item.dueDate).getDate();
      const arr = byDay.get(d) ?? [];
      arr.push({ title: item.title, type: item.type });
      byDay.set(d, arr);
    }
    const cells: { day: number | null; items: { title: string; type: string }[] }[] = [];
    for (let i = 0; i < startOffset; i++) cells.push({ day: null, items: [] });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, items: byDay.get(d) ?? [] });
    return cells;
  }, [month, data]);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <div className="space-y-3" data-testid="calendar-view">
      <div className="flex items-center justify-between">
        <Button variant="outline" size="icon" onClick={() => shiftMonth(-1)} aria-label="Previous month">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <p className="text-sm font-medium">{month}</p>
        <Button variant="outline" size="icon" onClick={() => shiftMonth(1)} aria-label="Next month">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      {isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="grid grid-cols-7 gap-1 text-xs">
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
            <div key={d} className="pb-1 text-center font-medium text-muted-foreground">
              {d}
            </div>
          ))}
          {grid.map((cell, i) => (
            <div key={i} className="min-h-16 rounded border p-1">
              {cell.day && (
                <>
                  <p className="text-right text-muted-foreground">{cell.day}</p>
                  <div className="space-y-0.5">
                    {cell.items.map((it, j) => (
                      <p key={j} className="truncate rounded bg-muted px-1" title={it.title}>
                        {it.title}
                      </p>
                    ))}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {!isLoading && (data?.items.length ?? 0) === 0 && <p className="text-center text-sm text-muted-foreground">Nothing due this month.</p>}
    </div>
  );
}
