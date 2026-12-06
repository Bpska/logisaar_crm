import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  IndianRupee,
  Plus,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UserSelect } from '@/components/common/user-select';
import { useProjects, useSaveProject } from '@/features/projects/api';
import { formatDate, formatINR, fullName, toNumber } from '@/lib/format';
import { Can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { Project } from '@/types';

export function ClientProjectsTab({ clientId }: { clientId: string }) {
  const { data, isLoading, error, refetch } = useProjects({ clientId, pageSize: 50 });
  const saveProject = useSaveProject();

  const [addOpen, setAddOpen] = useState(false);
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'completed'>('all');

  // New Project Form State
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [durationDays, setDurationDays] = useState(30);
  const [managerId, setManagerId] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-64" />;

  const projects = data?.data ?? [];

  // Metrics
  const totalWorks = projects.length;
  const completedWorks = projects.filter((p) => p.status === 'completed').length;
  const activeWorks = projects.filter((p) => p.status !== 'completed' && p.status !== 'cancelled').length;
  const totalBudget = projects.reduce((sum, p) => sum + toNumber(p.budget), 0);

  const filtered = projects.filter((p) => {
    if (filterStatus === 'active') return p.status !== 'completed' && p.status !== 'cancelled';
    if (filterStatus === 'completed') return p.status === 'completed';
    return true;
  });

  const handleQuickDuration = (days: number) => {
    setDurationDays(days);
  };

  const handleCreateWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Work / Project title is required');
      return;
    }
    setSaving(true);
    try {
      const startDate = new Date();
      const dueDate = new Date(startDate.getTime() + durationDays * 86_400_000);
      const codePrefix = name.slice(0, 3).toUpperCase().replace(/[^A-Z]/g, 'WRK');
      const code = `${codePrefix || 'WRK'}-${Math.floor(100 + Math.random() * 900)}`;

      await saveProject.mutateAsync({
        clientId,
        name: name.trim(),
        code,
        budget: budget.trim() || undefined,
        startDate: startDate.toISOString(),
        dueDate: dueDate.toISOString(),
        managerId: managerId ?? undefined,
        description: description.trim() || undefined,
        status: 'in_progress',
        priority: 'medium',
        progressPercent: 0,
      } as Partial<Project>);

      toast.success('Client work scheduled successfully!');
      setAddOpen(false);
      setName('');
      setBudget('');
      setDescription('');
      setDurationDays(30);
      refetch();
    } catch (err) {
      toast.error('Failed to create work: ' + ((err as Error).message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  const getDaysBadge = (project: Project) => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);

    if (project.status === 'completed') {
      const completedDate = project.completedAt ? new Date(project.completedAt) : null;
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Completed {completedDate ? `(${formatDate(completedDate.toISOString())})` : ''}
        </span>
      );
    }

    if (!project.dueDate) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5" /> No due date
        </span>
      );
    }

    const due = new Date(project.dueDate);
    due.setHours(0, 0, 0, 0);
    const diffDays = Math.ceil((due.getTime() - now.getTime()) / 86_400_000);

    if (diffDays < 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
          <AlertCircle className="h-3.5 w-3.5" />
          Overdue by {Math.abs(diffDays)} day{Math.abs(diffDays) > 1 ? 's' : ''}
        </span>
      );
    }

    if (diffDays === 0) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400">
          🔥 Due Today!
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
        <Clock className="h-3.5 w-3.5" />
        {diffDays} day{diffDays > 1 ? 's' : ''} remaining
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Metric Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-3 sm:p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Works</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{totalWorks}</p>
        </Card>
        <Card className="p-3 sm:p-4">
          <p className="text-xs font-medium text-muted-foreground">Active in Progress</p>
          <p className="mt-1 text-2xl font-bold text-primary">{activeWorks}</p>
        </Card>
        <Card className="p-3 sm:p-4">
          <p className="text-xs font-medium text-muted-foreground">Completed</p>
          <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">{completedWorks}</p>
        </Card>
        <Card className="p-3 sm:p-4">
          <p className="text-xs font-medium text-muted-foreground">Total Value</p>
          <p className="mt-1 text-2xl font-bold text-foreground">{formatINR(totalBudget)}</p>
        </Card>
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 p-1 text-xs">
          <button
            type="button"
            onClick={() => setFilterStatus('all')}
            className={cn('rounded-md px-3 py-1 font-medium transition-colors', filterStatus === 'all' ? 'bg-background shadow-xs text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground')}
          >
            All Works ({totalWorks})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('active')}
            className={cn('rounded-md px-3 py-1 font-medium transition-colors', filterStatus === 'active' ? 'bg-background shadow-xs text-primary font-semibold' : 'text-muted-foreground hover:text-foreground')}
          >
            Active ({activeWorks})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('completed')}
            className={cn('rounded-md px-3 py-1 font-medium transition-colors', filterStatus === 'completed' ? 'bg-background shadow-xs text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-muted-foreground hover:text-foreground')}
          >
            Completed ({completedWorks})
          </button>
        </div>

        <Can permission="projects:write">
          <Button onClick={() => setAddOpen(true)} className="w-full sm:w-auto">
            <Plus className="mr-1.5 h-4 w-4" /> Add Client Work
          </Button>
        </Can>
      </div>

      {/* Projects List */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No client works found"
          description={totalWorks === 0 ? 'No delivery works or projects scheduled for this client yet.' : 'No works match the selected filter.'}
          action={
            totalWorks === 0 ? (
              <Can permission="projects:write">
                <Button onClick={() => setAddOpen(true)} variant="outline">
                  <Plus className="mr-1.5 h-4 w-4" /> Schedule First Work
                </Button>
              </Can>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((p) => {
            const budgetVal = toNumber(p.budget);
            return (
              <Card key={p.id} className="relative overflow-hidden border transition-all hover:border-primary/50 hover:shadow-md">
                <CardContent className="space-y-4 p-5">
                  {/* Top Row: Title, Code & Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {p.code && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                            {p.code}
                          </span>
                        )}
                        <StatusBadge value={p.status} />
                      </div>
                      <Link
                        to={`/projects/${p.id}`}
                        className="mt-1 block truncate text-base font-semibold hover:text-primary hover:underline"
                        title={p.name}
                      >
                        {p.name}
                      </Link>
                    </div>
                    {getDaysBadge(p)}
                  </div>

                  {/* Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-muted-foreground">Progress</span>
                      <span className="font-bold text-foreground">{p.progressPercent}%</span>
                    </div>
                    <Progress value={p.progressPercent} className="h-2" aria-label={`${p.name} progress`} />
                  </div>

                  {/* Pricing and Timeline Details */}
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/30 p-2.5 text-xs">
                    <div>
                      <p className="text-muted-foreground">Price / Value</p>
                      <p className="font-semibold text-foreground">
                        {budgetVal > 0 ? formatINR(budgetVal) : 'Not specified'}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Target Deadline</p>
                      <p className="font-semibold text-foreground">
                        {p.dueDate ? formatDate(p.dueDate) : 'No deadline'}
                      </p>
                    </div>
                    {p.startDate && (
                      <div>
                        <p className="text-muted-foreground">Started On</p>
                        <p className="font-medium text-foreground">{formatDate(p.startDate)}</p>
                      </div>
                    )}
                    {p.manager && (
                      <div>
                        <p className="text-muted-foreground">Assigned Lead</p>
                        <p className="truncate font-medium text-foreground">{fullName(p.manager)}</p>
                      </div>
                    )}
                  </div>

                  {/* Description if present */}
                  {p.description && (
                    <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
                  )}

                  {/* Footer Action */}
                  <div className="flex items-center justify-between border-t pt-3">
                    <span className="text-xs text-muted-foreground">
                      Created {formatDate(p.createdAt)}
                    </span>
                    <Button asChild variant="ghost" size="sm" className="h-8 gap-1 text-xs">
                      <Link to={`/projects/${p.id}`}>
                        Open Work Details <ExternalLink className="h-3 w-3" />
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Client Work Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleCreateWork}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" /> Schedule Client Work
              </DialogTitle>
              <DialogDescription>
                Define the service, delivery deadline, and price for this client.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-4 text-sm">
              <div className="space-y-1.5">
                <Label htmlFor="work-name">
                  Work / Project Title <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="work-name"
                  placeholder="e.g. Website Redesign & SEO Setup"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="work-budget">Agreed Price / Value (INR ₹)</Label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="work-budget"
                    placeholder="e.g. 75000"
                    type="number"
                    min="0"
                    step="500"
                    className="pl-9"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Estimated Days to Complete</Label>
                <div className="flex flex-wrap gap-2">
                  {[7, 14, 30, 45, 60, 90].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleQuickDuration(d)}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-medium transition-all',
                        durationDays === d
                          ? 'border-primary bg-primary text-primary-foreground font-semibold shadow-xs'
                          : 'border-border bg-background hover:border-primary/50 text-muted-foreground',
                      )}
                    >
                      {d} Days
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Input
                    type="number"
                    min="1"
                    max="365"
                    className="w-24 text-center"
                    value={durationDays}
                    onChange={(e) => setDurationDays(parseInt(e.target.value) || 30)}
                  />
                  <span className="text-xs text-muted-foreground">custom days duration</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Assigned Work Manager</Label>
                <UserSelect value={managerId} onChange={setManagerId} placeholder="Select team member..." />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="work-desc">Scope / Deliverables Description</Label>
                <Textarea
                  id="work-desc"
                  placeholder="Key deliverables, milestones, or specific client instructions..."
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Scheduling...' : 'Schedule Work'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
