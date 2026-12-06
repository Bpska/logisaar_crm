import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatINR, formatINRCompact, humanize, toNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useProjectProfitability } from '../api';
import { DateRangeFilter, PRIMARY, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, formatMinutes, formatPercent, tooltipStyle, useReportRange } from '../report-ui';

export default function ProjectProfitabilityPage() {
  const { params } = useReportRange();
  const [rate, setRate] = useState('500');
  const n = Number(rate);
  const hourlyCostInr = rate !== '' && Number.isFinite(n) && n >= 0 && n <= 100000 ? n : undefined;
  const query = useProjectProfitability({ ...params, hourlyCostInr });

  return (
    <ReportSection
      title="Project profitability"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'Invoiced revenue vs estimated cost of logged hours.'}
      filters={
        <DateRangeFilter defaultHint="Default: lifetime">
          <div className="space-y-1">
            <Label htmlFor="profit-rate" className="text-xs">
              Cost / hour (₹)
            </Label>
            <Input id="profit-rate" type="number" min={0} max={100000} className="w-28" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
        </DateRangeFilter>
      }
    >
      <ReportState query={query} isEmpty={(d) => d.projects.length === 0} emptyTitle="No projects to report on">
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Invoiced" value={formatINR(d.totals.invoicedInr)} hint={`${formatINR(d.totals.collectedInr)} collected`} />
              <StatTile label="Logged time" value={formatMinutes(d.totals.loggedMinutes)} />
              <StatTile label="Estimated cost" value={formatINR(d.totals.estimatedCostInr)} hint={`at ${formatINR(d.assumptions.hourlyCostInr)}/h`} />
              <StatTile label="Margin" value={formatINR(d.totals.marginInr)} hint={formatPercent(d.totals.marginPercent)} />
              <StatTile label="Revenue / hour" value={d.totals.revenuePerLoggedHourInr ? formatINR(d.totals.revenuePerLoggedHourInr) : '-'} />
            </StatGrid>
            <Card>
              <CardHeader>
                <CardTitle>Invoiced vs estimated cost</CardTitle>
                <CardDescription>Top 10 projects by invoiced revenue</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[...d.projects]
                      .sort((a, b) => toNumber(b.invoicedInr) - toNumber(a.invoicedInr))
                      .slice(0, 10)
                      .map((p) => ({ name: p.code ?? p.name, invoiced: toNumber(p.invoicedInr), cost: toNumber(p.estimatedCostInr) }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis tickFormatter={(v: number) => formatINRCompact(v)} {...axisProps} width={64} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="invoiced" name="Invoiced" fill={PRIMARY} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="cost" name="Est. cost" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Client</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Budget</TableHead>
                    <TableHead className="text-right">Invoiced</TableHead>
                    <TableHead className="text-right">Logged</TableHead>
                    <TableHead className="text-right">Est. cost</TableHead>
                    <TableHead className="text-right">Margin</TableHead>
                    <TableHead className="text-right">Margin %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.projects.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>
                        <Link to={`/projects/${p.id}`} className="hover:underline">
                          {p.name}
                        </Link>
                      </TableCell>
                      <TableCell>{p.client?.name ?? '-'}</TableCell>
                      <TableCell>{humanize(p.status)}</TableCell>
                      <TableCell className="text-right tabular-nums">{p.budgetInr ? formatINR(p.budgetInr) : '-'}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(p.invoicedInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMinutes(p.loggedMinutes)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(p.estimatedCostInr)}</TableCell>
                      <TableCell className={cn('text-right tabular-nums', toNumber(p.marginInr) < 0 && 'text-destructive')}>{formatINR(p.marginInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(p.marginPercent)}</TableCell>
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
