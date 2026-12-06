import { Link } from 'react-router-dom';
import { AlertTriangle, FolderKanban, IndianRupee, Receipt, UserPlus, type LucideIcon } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/common/page-header';
import { ErrorState, EmptyState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';
import { formatDate, formatINR, formatINRCompact, humanize, isOverdue, toNumber } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import { useDashboard } from './api';
import { cn } from '@/lib/utils';

const COLORS = ['#4f46e5', '#7c3aed', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#64748b', '#14b8a6', '#f97316'];

function Kpi({ label, value, icon: Icon, tone }: { label: string; value: string; icon: LucideIcon; tone?: 'danger' }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div className={cn('rounded-lg p-2.5', tone === 'danger' ? 'bg-destructive/10 text-destructive' : 'bg-accent text-accent-foreground')}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="truncate text-xl font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

const tooltipStyle = {
  backgroundColor: 'hsl(var(--popover))',
  border: '1px solid hsl(var(--border))',
  borderRadius: 8,
  color: 'hsl(var(--popover-foreground))',
  fontSize: 12,
};

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, error, refetch } = useDashboard();

  return (
    <div>
      <PageHeader title={`Hello${user ? `, ${user.firstName}` : ''}`} description="Here's what's happening across your pipeline and delivery." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-72" />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Kpi label="Open leads" value={String(data.kpis.openLeads)} icon={UserPlus} />
            <Kpi label="Won this month" value={formatINR(data.kpis.wonThisMonthInr)} icon={IndianRupee} />
            <Kpi label="Active projects" value={String(data.kpis.activeProjects)} icon={FolderKanban} />
            <Kpi label="Overdue tasks" value={String(data.kpis.overdueTasks)} icon={AlertTriangle} tone={data.kpis.overdueTasks > 0 ? 'danger' : undefined} />
            <Kpi label="Outstanding" value={formatINR(data.kpis.outstandingInvoicesInr)} icon={Receipt} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Leads by source</CardTitle>
                <CardDescription>Where new business comes from</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                {data.leadsBySource.length === 0 ? (
                  <EmptyState title="No lead data yet" />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={data.leadsBySource.map((d) => ({ name: humanize(d.source), value: d.count }))} dataKey="value" nameKey="name" innerRadius={50} outerRadius={85} paddingAngle={2}>
                        {data.leadsBySource.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Pipeline by stage</CardTitle>
                <CardDescription>Open deal value (INR)</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.pipelineByStage.map((d) => ({ stage: d.stage, value: toNumber(d.valueInr) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="stage" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v: number) => formatINRCompact(v)} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={60} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} cursor={{ fill: 'hsl(var(--muted))' }} />
                    <Bar dataKey="value" fill="#7c3aed" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Revenue, last 6 months</CardTitle>
                <CardDescription>Payments received (INR)</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.revenueLast6Months.map((d) => ({ month: d.month, value: toNumber(d.amountInr) }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v: number) => formatINRCompact(v)} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={60} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => formatINR(v)} />
                    <Line type="monotone" dataKey="value" stroke="#4f46e5" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div className="space-y-1.5">
                <CardTitle>My tasks</CardTitle>
                <CardDescription>Assigned to you, soonest first</CardDescription>
              </div>
              <Link to="/tasks" className="text-sm font-medium text-primary hover:underline">
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {data.myTasks.length === 0 ? (
                <EmptyState title="Nothing on your plate" description="Tasks assigned to you will show up here." />
              ) : (
                <ul className="divide-y">
                  {data.myTasks.map((t) => (
                    <li key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <Link to={t.projectId ? `/projects/${t.projectId}` : '/tasks'} className="truncate font-medium hover:underline">
                          {t.title}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground">{t.project?.name}</p>
                      </div>
                      <StatusBadge value={t.priority} />
                      <StatusBadge value={t.status} />
                      <span className={cn('w-24 text-right text-xs', isOverdue(t.dueDate) && t.status !== 'done' ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                        {formatDate(t.dueDate, 'dd MMM')}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
