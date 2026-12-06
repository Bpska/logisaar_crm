import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { humanize } from '@/lib/format';
import { useSla } from '../api';
import { DateRangeFilter, PRIMARY, PRIMARY_LIGHT, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, formatMinutes, tooltipStyle, useReportRange, userLabel } from '../report-ui';
import type { SlaSummary } from '../types';

function SummaryCells({ s }: { s: SlaSummary }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">{s.conversations}</TableCell>
      <TableCell className="text-right tabular-nums">{s.awaitingFirstResponse}</TableCell>
      <TableCell className="text-right tabular-nums">{formatMinutes(s.avgFirstResponseMinutes)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatMinutes(s.medianFirstResponseMinutes)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatMinutes(s.avgReplyMinutes)}</TableCell>
      <TableCell className="text-right tabular-nums">{formatMinutes(s.avgResolutionMinutes)}</TableCell>
    </>
  );
}

function SummaryHead({ first }: { first: string }) {
  return (
    <TableRow>
      <TableHead>{first}</TableHead>
      <TableHead className="text-right">Conversations</TableHead>
      <TableHead className="text-right">Awaiting reply</TableHead>
      <TableHead className="text-right">Avg first response</TableHead>
      <TableHead className="text-right">Median first response</TableHead>
      <TableHead className="text-right">Avg reply</TableHead>
      <TableHead className="text-right">Avg resolution</TableHead>
    </TableRow>
  );
}

export default function SlaPage() {
  const { params } = useReportRange();
  const query = useSla(params);

  return (
    <ReportSection
      title="Response-time SLA"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'First-response, reply and resolution times for email & WhatsApp.'}
      filters={<DateRangeFilter defaultHint="Default: last 30 days" />}
    >
      <ReportState query={query} isEmpty={(d) => d.overall.conversations === 0} emptyTitle="No conversations in this period">
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Conversations" value={d.overall.conversations} hint={`${d.overall.resolved} resolved`} />
              <StatTile label="Awaiting first reply" value={d.overall.awaitingFirstResponse} />
              <StatTile label="Avg first response" value={formatMinutes(d.overall.avgFirstResponseMinutes)} hint={`median ${formatMinutes(d.overall.medianFirstResponseMinutes)}`} />
              <StatTile label="Avg reply" value={formatMinutes(d.overall.avgReplyMinutes)} />
              <StatTile label="Avg resolution" value={formatMinutes(d.overall.avgResolutionMinutes)} hint={`median ${formatMinutes(d.overall.medianResolutionMinutes)}`} />
            </StatGrid>
            <Card>
              <CardHeader>
                <CardTitle>By channel</CardTitle>
                <CardDescription>Average minutes to first response and to resolution</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.byChannel.map((c) => ({ channel: humanize(c.channel), firstResponse: c.avgFirstResponseMinutes ?? 0, resolution: c.avgResolutionMinutes ?? 0 }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="channel" {...axisProps} />
                    <YAxis tickFormatter={(v: number) => formatMinutes(v)} {...axisProps} width={56} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatMinutes(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="firstResponse" name="First response" fill={PRIMARY} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="resolution" name="Resolution" fill={PRIMARY_LIGHT} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>By assignee</CardTitle>
              </CardHeader>
              <Table>
                <TableHeader>
                  <SummaryHead first="Assignee" />
                </TableHeader>
                <TableBody>
                  {d.byAssignee.map((a) => (
                    <TableRow key={a.assignee?.id ?? 'unassigned'}>
                      <TableCell>{userLabel(a.assignee)}</TableCell>
                      <SummaryCells s={a} />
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
