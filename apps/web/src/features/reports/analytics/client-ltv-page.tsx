import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatINR, formatINRCompact, humanize, toNumber } from '@/lib/format';
import { useClientLtv } from '../api';
import { DateRangeFilter, PRIMARY, PRIMARY_LIGHT, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, tooltipStyle, useReportRange } from '../report-ui';

export default function ClientLtvPage() {
  const { params } = useReportRange();
  const query = useClientLtv(params);

  return (
    <ReportSection
      title="Client lifetime value"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'Invoiced and collected revenue per client.'}
      filters={<DateRangeFilter defaultHint="Default: lifetime" />}
    >
      <ReportState query={query} isEmpty={(d) => d.clients.length === 0} emptyTitle="No clients yet">
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Clients" value={d.summary.clients} hint={`avg tenure ${Math.round(d.summary.avgTenureDays)} days`} />
              <StatTile label="Total invoiced" value={formatINR(d.summary.totalInvoicedInr)} hint={`${formatINR(d.summary.totalCollectedInr)} collected`} />
              <StatTile label="Average LTV" value={formatINR(d.summary.avgLtvInr)} />
              <StatTile label="Median LTV" value={formatINR(d.summary.medianLtvInr)} />
              <StatTile label="Avg deal size" value={formatINR(d.summary.avgDealSizeInr)} hint={`${d.summary.wonDeals} won deals`} />
            </StatGrid>
            <Card>
              <CardHeader>
                <CardTitle>Top clients</CardTitle>
                <CardDescription>Invoiced vs collected, top 10 by invoiced</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={[...d.clients]
                      .sort((a, b) => toNumber(b.invoicedInr) - toNumber(a.invoicedInr))
                      .slice(0, 10)
                      .map((c) => ({ name: c.name, invoiced: toNumber(c.invoicedInr), collected: toNumber(c.collectedInr) }))}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis tickFormatter={(v: number) => formatINRCompact(v)} {...axisProps} width={64} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="invoiced" name="Invoiced" fill={PRIMARY} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="collected" name="Collected" fill={PRIMARY_LIGHT} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Tenure</TableHead>
                    <TableHead className="text-right">Invoices</TableHead>
                    <TableHead className="text-right">Invoiced</TableHead>
                    <TableHead className="text-right">Collected</TableHead>
                    <TableHead className="text-right">Avg / month</TableHead>
                    <TableHead className="text-right">Won deals</TableHead>
                    <TableHead className="text-right">Avg deal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.clients.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <Link to={`/clients/${c.id}`} className="hover:underline">
                          {c.name}
                        </Link>
                      </TableCell>
                      <TableCell>{humanize(c.status)}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.tenureDays}d</TableCell>
                      <TableCell className="text-right tabular-nums">{c.invoiceCount}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(c.invoicedInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(c.collectedInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(c.avgMonthlyRevenueInr)}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.wonDeals}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(c.avgDealSizeInr)}</TableCell>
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
