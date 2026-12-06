import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { formatINR, formatINRCompact, humanize, toNumber } from '@/lib/format';
import { useDashboard } from './api';

const tooltipStyle = {
  backgroundColor: 'hsl(var(--popover))',
  border: '1px solid hsl(var(--border))',
  borderRadius: 8,
  fontSize: 12,
  color: 'hsl(var(--popover-foreground))',
};

export default function ReportsPage() {
  const { data, isLoading, error, refetch } = useDashboard();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-96" />;
  const total6m = data.revenueLast6Months.reduce((s, r) => s + toNumber(r.amountInr), 0);

  return (
    <div>
      <PageHeader title="Reports" description="Revenue, pipeline and lead-source performance." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Revenue, last 6 months</CardTitle>
            <CardDescription>Total {formatINR(total6m)}</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.revenueLast6Months.map((r) => ({ month: r.month, value: toNumber(r.amountInr) }))}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={(v: number) => formatINRCompact(v)} tickLine={false} axisLine={false} tick={{ fontSize: 12 }} width={64} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                <Bar dataKey="value" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Pipeline by stage</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {data.pipelineByStage.map((s) => (
                <li key={s.stage} className="flex justify-between py-2">
                  <span>{s.stage}</span>
                  <span className="tabular-nums">{formatINR(s.valueInr)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Leads by source</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {data.leadsBySource.map((s) => (
                <li key={s.source} className="flex justify-between py-2">
                  <span>{humanize(s.source)}</span>
                  <span className="tabular-nums">{s.count}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
