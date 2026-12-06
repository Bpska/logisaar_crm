import { useState } from 'react';
import { Check, TrendingUp, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FileList } from '@/components/common/file-list';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { InvoiceTable } from '@/features/invoices/invoice-table';
import { getErrorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAuthStore } from '@/stores/auth';
import { useDecideApproval, usePortalApprovals, usePortalFiles, usePortalInvoices, usePortalMe, usePortalProjects, usePortalSeoReports } from './api';

export function PortalProjectsPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, error, refetch } = usePortalProjects();
  const { data: me } = usePortalMe();
  return (
    <div>
      <PageHeader title={`Welcome${user ? `, ${user.firstName}` : ''}`} description={me?.organization?.portalWelcomeMessage || "Here's where your projects stand."} />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-48" />
      ) : !data?.data.length ? (
        <EmptyState title="No projects yet" description="Your team at Logisaar will add projects here." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.data.map((p) => (
            <Card key={p.id}>
              <CardContent className="space-y-3 p-5">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold">{p.name}</p>
                  <StatusBadge value={p.status} />
                </div>
                <Progress value={p.progressPercent} aria-label={`${p.name} progress`} />
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>{p.progressPercent}% complete</span>
                  <span>Due {formatDate(p.dueDate)}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function PortalFilesPage() {
  const { data, isLoading, error, refetch } = usePortalFiles();
  return (
    <div>
      <PageHeader title="Files" description="Documents and deliverables shared with you." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-40" />
      ) : !data?.data.length ? (
        <EmptyState title="No files shared yet" />
      ) : (
        <FileList files={data.data} />
      )}
    </div>
  );
}

export function PortalInvoicesPage() {
  const { data, isLoading, error, refetch } = usePortalInvoices();
  return (
    <div>
      <PageHeader title="Invoices" description="Your billing history and outstanding balances." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-40" />
      ) : !data?.data.length ? (
        <EmptyState title="No invoices yet" />
      ) : (
        <InvoiceTable invoices={data.data} hideClient basePath="/portal/invoices" />
      )}
    </div>
  );
}

export function PortalApprovalsPage() {
  const { data, isLoading, error, refetch } = usePortalApprovals();
  const decide = useDecideApproval();
  const [comments, setComments] = useState<Record<string, string>>({});
  const pending = data?.data.filter((a) => a.status === 'pending') ?? [];
  const done = data?.data.filter((a) => a.status !== 'pending') ?? [];

  const act = (id: string, decision: 'approved' | 'rejected') =>
    decide.mutate(
      { id, decision, comment: comments[id]?.trim() || undefined },
      {
        onSuccess: () => toast.success(decision === 'approved' ? 'Approved' : 'Rejected'),
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );

  return (
    <div>
      <PageHeader title="Approvals" description="Review and sign off on milestones and deliverables." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="space-y-6">
          {pending.length === 0 ? (
            <EmptyState icon={Check} title="Nothing waiting on you" description="Approval requests will appear here." />
          ) : (
            pending.map((a) => (
              <Card key={a.id}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{a.title}</p>
                      {a.projectName && <p className="text-sm text-muted-foreground">{a.projectName}</p>}
                    </div>
                    <span className="text-xs text-muted-foreground">Requested {formatDate(a.requestedAt)}</span>
                  </div>
                  {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
                  <Textarea
                    rows={2}
                    placeholder="Optional comment..."
                    aria-label={`Comment for ${a.title}`}
                    value={comments[a.id] ?? ''}
                    onChange={(e) => setComments((c) => ({ ...c, [a.id]: e.target.value }))}
                  />
                  <div className="flex justify-end gap-2">
                    <Button variant="outline" onClick={() => act(a.id, 'rejected')} disabled={decide.isPending}>
                      <X /> Reject
                    </Button>
                    <Button onClick={() => act(a.id, 'approved')} disabled={decide.isPending}>
                      <Check /> Approve
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
          {done.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-muted-foreground">History</h2>
              <Card>
                <ul className="divide-y">
                  {done.map((a) => (
                    <li key={a.id} className="flex items-center justify-between px-4 py-3 text-sm">
                      <span>{a.title}</span>
                      <StatusBadge value={a.status} />
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function PortalSeoReportsPage() {
  const { data, isLoading, error, refetch } = usePortalSeoReports();
  return (
    <div>
      <PageHeader title="SEO & Marketing Reports" description="Monthly rankings, traffic and the work completed on your account." />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-40" />
      ) : !data?.data.length ? (
        <EmptyState icon={TrendingUp} title="No reports published yet" description="Your account manager will publish monthly SEO/marketing reports here." />
      ) : (
        <div className="space-y-4">
          {data.data.map((r) => {
            const rankings = r.metrics.rankings ?? [];
            const traffic = r.metrics.traffic;
            return (
              <Card key={r.id}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {new Date(`${r.period}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      {typeof r.metrics.leadsGenerated === 'number' && <Badge variant="secondary">{r.metrics.leadsGenerated} leads generated</Badge>}
                      {r.publishedAt && <span>Published {formatDate(r.publishedAt)}</span>}
                    </div>
                  </div>
                  {r.metrics.workSummary && <p className="text-sm text-muted-foreground">{r.metrics.workSummary}</p>}
                  {traffic && (
                    <div className="flex gap-6 rounded-md bg-muted/40 p-3 text-sm">
                      {traffic.sessions != null && (
                        <div>
                          <p className="text-xs text-muted-foreground">Sessions</p>
                          <p className="font-semibold">{traffic.sessions.toLocaleString()}</p>
                        </div>
                      )}
                      {traffic.users != null && (
                        <div>
                          <p className="text-xs text-muted-foreground">Users</p>
                          <p className="font-semibold">{traffic.users.toLocaleString()}</p>
                        </div>
                      )}
                      {traffic.change != null && (
                        <div>
                          <p className="text-xs text-muted-foreground">Change</p>
                          <p className={`font-semibold ${traffic.change >= 0 ? 'text-emerald-600' : 'text-destructive'}`}>
                            {traffic.change >= 0 ? '+' : ''}
                            {traffic.change}%
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                  {rankings.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-medium text-muted-foreground">Keyword rankings</p>
                      <ul className="space-y-1 text-sm">
                        {rankings.map((kw, i) => (
                          <li key={i} className="flex items-center justify-between">
                            <span>{kw.keyword}</span>
                            <span className="flex items-center gap-2">
                              <span className="font-medium">#{kw.position}</span>
                              {typeof kw.change === 'number' && kw.change !== 0 && (
                                <span className={kw.change > 0 ? 'text-emerald-600' : 'text-destructive'}>
                                  {kw.change > 0 ? `▲ ${kw.change}` : `▼ ${Math.abs(kw.change)}`}
                                </span>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {r.reportUrl && (
                    <a href={r.reportUrl} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium text-primary hover:underline">
                      Download full report
                    </a>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
