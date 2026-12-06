import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LEAD_SOURCES } from '@logisaar/shared-types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatINR, humanize } from '@/lib/format';
import { useSalesFunnel } from '../api';
import { DateRangeFilter, PRIMARY, PRIMARY_LIGHT, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, formatPercent, selectClass, tooltipStyle, useReportRange } from '../report-ui';
import type { SalesFunnelReport } from '../types';

function DealFunnelCard({ deals }: { deals: SalesFunnelReport['deals'] }) {
  const [pipelineId, setPipelineId] = useState<string>('');
  const pipelines = deals.pipelines;
  const pipeline = pipelines.find((p) => p.id === pipelineId) ?? pipelines.find((p) => p.isDefault) ?? pipelines[0];
  if (!pipeline) return null;
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle>Deal funnel</CardTitle>
          <CardDescription>
            {deals.totals.created} deals created · {deals.totals.won} won ({formatPercent(deals.totals.winRatePercent)}) · {formatINR(deals.totals.wonValueInr)} won
          </CardDescription>
        </div>
        {pipelines.length > 1 && (
          <select aria-label="Pipeline" className={selectClass} value={pipeline.id} onChange={(e) => setPipelineId(e.target.value)}>
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </CardHeader>
      <CardContent className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={[...pipeline.stages].sort((a, b) => a.position - b.position)}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
            <XAxis dataKey="name" {...axisProps} />
            <YAxis allowDecimals={false} {...axisProps} width={40} />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'hsl(var(--muted))' }} />
            <Bar dataKey="reached" name="Reached" fill={PRIMARY} radius={[4, 4, 0, 0]} />
            <Bar dataKey="current" name="Currently here" fill={PRIMARY_LIGHT} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

export default function SalesFunnelPage() {
  const { params } = useReportRange();
  const [source, setSource] = useState('');
  const query = useSalesFunnel({ ...params, source: source || undefined });

  return (
    <ReportSection
      title="Sales funnel"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'Lead and deal conversion by stage.'}
      filters={
        <DateRangeFilter defaultHint="Default: last 90 days">
          <div className="space-y-1">
            <Label htmlFor="funnel-source" className="text-xs">
              Source
            </Label>
            <select id="funnel-source" className={selectClass} value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">All sources</option>
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </select>
          </div>
        </DateRangeFilter>
      }
    >
      <ReportState query={query} isEmpty={(d) => d.totals.created === 0 && d.deals.totals.created === 0} emptyTitle="No leads or deals in this period">
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Leads created" value={d.totals.created} />
              <StatTile label="Open" value={d.totals.open} />
              <StatTile label="Won" value={d.totals.won} />
              <StatTile label="Lost" value={d.totals.lost} />
              <StatTile label="Conversion" value={formatPercent(d.totals.overallConversionPercent)} />
            </StatGrid>
            <Card>
              <CardHeader>
                <CardTitle>Lead funnel</CardTitle>
                <CardDescription>Leads that reached each status (or beyond)</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.stages.map((s) => ({ ...s, label: humanize(s.stage) }))} layout="vertical" margin={{ left: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                    <XAxis type="number" allowDecimals={false} {...axisProps} />
                    <YAxis type="category" dataKey="label" {...axisProps} width={96} />
                    <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Bar dataKey="reached" name="Reached" fill={PRIMARY} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Stage</TableHead>
                    <TableHead className="text-right">Reached</TableHead>
                    <TableHead className="text-right">Currently here</TableHead>
                    <TableHead className="text-right">Lost here</TableHead>
                    <TableHead className="text-right">From previous</TableHead>
                    <TableHead className="text-right">From start</TableHead>
                    <TableHead className="text-right">Drop-off</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.stages.map((s) => (
                    <TableRow key={s.stage}>
                      <TableCell>{humanize(s.stage)}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.reached}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.current}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.lostAtStage}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(s.conversionFromPreviousPercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(s.conversionFromStartPercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.dropOff}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
            <DealFunnelCard deals={d.deals} />
          </div>
        )}
      </ReportState>
    </ReportSection>
  );
}
