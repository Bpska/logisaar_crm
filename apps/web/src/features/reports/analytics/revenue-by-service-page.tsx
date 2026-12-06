import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatINR, formatINRCompact, humanize, toNumber } from '@/lib/format';
import { useRevenueByService } from '../api';
import { CHART_COLORS, DateRangeFilter, PRIMARY, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, formatPercent, tooltipStyle, useReportRange } from '../report-ui';

export default function RevenueByServicePage() {
  const { params } = useReportRange();
  const query = useRevenueByService(params);

  return (
    <ReportSection
      title="Revenue by service"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'Issued invoice revenue (ex-GST) by service.'}
      filters={<DateRangeFilter defaultHint="Default: last 90 days" />}
    >
      <ReportState query={query} isEmpty={(d) => d.byService.length === 0 && d.wonDealsByServiceType.length === 0} emptyTitle="No invoiced revenue in this period">
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Revenue (ex-GST)" value={formatINR(d.totals.revenueInr)} />
              <StatTile label="Gross (incl. GST)" value={formatINR(d.totals.grossInr)} />
              <StatTile label="Line items" value={d.totals.lineItems} />
            </StatGrid>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>By service type</CardTitle>
                  <CardDescription>Share of revenue (ex-GST)</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={d.byType.map((t) => ({ name: humanize(t.type), value: toNumber(t.revenueInr) }))} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                        {d.byType.map((t, i) => (
                          <Cell key={t.type} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} />
                    </PieChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Top services</CardTitle>
                  <CardDescription>Revenue (ex-GST), top 10</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={d.byService.slice(0, 10).map((s) => ({ name: s.name, value: toNumber(s.revenueInr) }))} layout="vertical" margin={{ left: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" tickFormatter={(v: number) => formatINRCompact(v)} {...axisProps} />
                      <YAxis type="category" dataKey="name" {...axisProps} width={120} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                      <Bar dataKey="value" name="Revenue" fill={PRIMARY} radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>
            </div>
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Service</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Line items</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Share</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.byService.map((s) => (
                    <TableRow key={s.serviceId ?? s.name}>
                      <TableCell>{s.name}</TableCell>
                      <TableCell>{s.type ? humanize(s.type) : '-'}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.lineItems}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.revenueInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.grossInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(s.sharePercent)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
            {d.wonDealsByServiceType.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Won deals by service type</CardTitle>
                  <CardDescription>Pipeline view of revenue won in the period</CardDescription>
                </CardHeader>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Deals</TableHead>
                      <TableHead className="text-right">Value</TableHead>
                      <TableHead className="text-right">Share</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {d.wonDealsByServiceType.map((t) => (
                      <TableRow key={t.type}>
                        <TableCell>{humanize(t.type)}</TableCell>
                        <TableCell className="text-right tabular-nums">{t.deals}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatINR(t.valueInr)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatPercent(t.sharePercent)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </div>
        )}
      </ReportState>
    </ReportSection>
  );
}
