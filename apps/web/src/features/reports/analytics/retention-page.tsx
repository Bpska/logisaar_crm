import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useRetention } from '../api';
import { DateRangeFilter, PRIMARY, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, formatPercent, tooltipStyle, useReportRange } from '../report-ui';

export default function RetentionPage() {
  const { params } = useReportRange();
  const query = useRetention(params);

  return (
    <ReportSection
      title="Retention & churn"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'Month-over-month active, new and churned clients.'}
      filters={<DateRangeFilter defaultHint="Default: last 12 months (max 36)" />}
    >
      <ReportState query={query} isEmpty={(d) => d.months.length === 0}>
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Active at start" value={d.summary.startActive} />
              <StatTile label="Active at end" value={d.summary.endActive} />
              <StatTile label="New clients" value={d.summary.totalNew} />
              <StatTile label="Churned" value={d.summary.totalChurned} hint={`${d.summary.currentlyPaused} currently paused`} />
              <StatTile label="Avg monthly churn" value={formatPercent(d.summary.avgMonthlyChurnPercent)} />
            </StatGrid>
            <Card>
              <CardHeader>
                <CardTitle>Active clients by month</CardTitle>
                <CardDescription>Bars: new vs churned · line: active at month end</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={d.months}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="month" {...axisProps} />
                    <YAxis allowDecimals={false} {...axisProps} width={40} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="new" name="New" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="churned" name="Churned" fill="#ec4899" radius={[4, 4, 0, 0]} />
                    <Line type="monotone" dataKey="endActive" name="Active" stroke={PRIMARY} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">Start</TableHead>
                    <TableHead className="text-right">New</TableHead>
                    <TableHead className="text-right">Churned</TableHead>
                    <TableHead className="text-right">End</TableHead>
                    <TableHead className="text-right">Churn rate</TableHead>
                    <TableHead className="text-right">Retention</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.months.map((m) => (
                    <TableRow key={m.key}>
                      <TableCell>{m.month}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.startActive}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.new}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.churned}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.endActive}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(m.churnRatePercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(m.retentionRatePercent)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>
        )}
      </ReportState>
    </ReportSection>
  );
}
