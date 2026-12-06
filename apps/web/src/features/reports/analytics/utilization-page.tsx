import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useUtilization } from '../api';
import { DateRangeFilter, PRIMARY, RangeCaption, ReportSection, ReportState, StatGrid, StatTile, axisProps, formatMinutes, formatPercent, tooltipStyle, useReportRange, userLabel } from '../report-ui';

export default function UtilizationPage() {
  const { params } = useReportRange();
  const [hours, setHours] = useState('40');
  const n = Number(hours);
  const hoursPerWeek = Number.isInteger(n) && n >= 1 && n <= 80 ? n : undefined;
  const query = useUtilization({ ...params, hoursPerWeek });

  return (
    <ReportSection
      title="Team utilization"
      description={query.data ? <RangeCaption range={query.data.range} /> : 'Time logged vs capacity, and task throughput per team member.'}
      filters={
        <DateRangeFilter defaultHint="Default: last 30 days">
          <div className="space-y-1">
            <Label htmlFor="util-hours" className="text-xs">
              Hours / week
            </Label>
            <Input id="util-hours" type="number" min={1} max={80} className="w-24" value={hours} onChange={(e) => setHours(e.target.value)} />
          </div>
        </DateRangeFilter>
      }
    >
      <ReportState query={query} isEmpty={(d) => d.members.length === 0} emptyTitle="No team members found">
        {(d) => (
          <div className="space-y-4">
            <StatGrid>
              <StatTile label="Utilization" value={formatPercent(d.totals.utilizationPercent)} hint={`${formatMinutes(d.totals.loggedMinutes)} of ${formatMinutes(d.totals.capacityMinutes)}`} />
              <StatTile label="Billable" value={formatPercent(d.totals.billablePercent)} hint={formatMinutes(d.totals.billableMinutes)} />
              <StatTile label="Tasks completed" value={d.totals.completed} hint={`${formatPercent(d.totals.onTimePercent)} on time`} />
              <StatTile label="Open tasks" value={d.totals.open} />
              <StatTile label="Overdue" value={d.totals.overdue} />
            </StatGrid>
            <Card>
              <CardHeader>
                <CardTitle>Utilization by member</CardTitle>
                <CardDescription>
                  Logged time vs capacity ({d.capacity.hoursPerWeek}h/week over {d.capacity.workingDays} working days)
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={d.members.map((m) => ({ name: userLabel(m.user), value: m.utilizationPercent }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" {...axisProps} />
                    <YAxis tickFormatter={(v: number) => `${v}%`} {...axisProps} width={48} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatPercent(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <ReferenceLine y={100} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
                    <Bar dataKey="value" name="Utilization" fill={PRIMARY} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead className="text-right">Completed</TableHead>
                    <TableHead className="text-right">On time</TableHead>
                    <TableHead className="text-right">Open</TableHead>
                    <TableHead className="text-right">Overdue</TableHead>
                    <TableHead className="text-right">Active projects</TableHead>
                    <TableHead className="text-right">Logged</TableHead>
                    <TableHead className="text-right">Billable</TableHead>
                    <TableHead className="text-right">Utilization</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.members.map((m) => (
                    <TableRow key={m.user.id}>
                      <TableCell>{userLabel(m.user)}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.completed}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(m.onTimePercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.open}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.overdue}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.activeProjects}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMinutes(m.loggedMinutes)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(m.billablePercent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatPercent(m.utilizationPercent)}</TableCell>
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
