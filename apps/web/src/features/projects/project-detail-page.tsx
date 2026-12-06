import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorState } from '@/components/common/empty-state';
import { RiskBadge } from '@/components/common/risk-badge';
import { StatusBadge } from '@/components/common/status-badge';
import { getErrorMessage } from '@/lib/api';
import { formatDate, formatINR, fullName } from '@/lib/format';
import { Can } from '@/lib/permissions';
import type { Task } from '@/types';
import { useCreateMilestone, useMilestones, useProject, useRecalculateRisk, useTasks } from './api';
import { CalendarView, GanttView } from './project-timeline';
import { SendProgressUpdateDialog } from './send-progress-update-dialog';
import { TaskBoard } from './task-board';
import { TaskFormDialog } from './task-form-dialog';

export default function ProjectDetailPage() {
  const { id = '' } = useParams();
  const { data: project, isLoading, error, refetch } = useProject(id);
  const milestones = useMilestones(id);
  const tasks = useTasks({ projectId: id, pageSize: 100, sort: 'position' }, !!id);
  const createMilestone = useCreateMilestone(id);
  const recalcRisk = useRecalculateRisk(id);
  const [taskOpen, setTaskOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [msName, setMsName] = useState('');
  const [updateOpen, setUpdateOpen] = useState(false);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !project) return <Skeleton className="h-96" />;

  return (
    <div>
      <Link to="/projects" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Projects
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
            <StatusBadge value={project.status} />
            <button
              type="button"
              onClick={() => recalcRisk.mutate(undefined, { onError: (e) => toast.error(getErrorMessage(e)) })}
              title="Click to recompute"
              className="cursor-pointer"
            >
              <RiskBadge level={project.riskLevel} />
            </button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {project.client && (
              <Link to={`/clients/${project.client.id}`} className="hover:underline">
                {project.client.name}
              </Link>
            )}
            {project.service && ` - ${project.service.name}`} - Manager: {fullName(project.manager)} - Due {formatDate(project.dueDate)}
            {project.budget ? ` - Budget ${formatINR(project.budget)}` : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <Can permission="projects:write">
            <Button variant="outline" onClick={() => setUpdateOpen(true)}>
              <Send /> Send progress update
            </Button>
          </Can>
          <Can permission="tasks:write">
            <Button
              onClick={() => {
                setEditing(null);
                setTaskOpen(true);
              }}
            >
              <Plus /> New task
            </Button>
          </Can>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-4">
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">{project.progressPercent}%</p>
              <Progress value={project.progressPercent} className="mt-3" aria-label="Project progress" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Milestones</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {milestones.data?.data.length === 0 && <p className="text-sm text-muted-foreground">No milestones yet.</p>}
              <ul className="space-y-2">
                {milestones.data?.data.map((m) => (
                  <li key={m.id} className="flex items-start justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.name}</p>
                      <p className="text-xs text-muted-foreground">Due {formatDate(m.dueDate)}</p>
                    </div>
                    <StatusBadge value={m.status} />
                  </li>
                ))}
              </ul>
              <Can permission="projects:write">
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!msName.trim()) return;
                    createMilestone.mutate(
                      { name: msName.trim() },
                      { onSuccess: () => setMsName(''), onError: (err) => toast.error(getErrorMessage(err)) },
                    );
                  }}
                >
                  <Input placeholder="New milestone" value={msName} onChange={(e) => setMsName(e.target.value)} aria-label="New milestone name" />
                  <Button type="submit" size="icon" variant="outline" aria-label="Add milestone" disabled={createMilestone.isPending}>
                    <Plus />
                  </Button>
                </form>
              </Can>
            </CardContent>
          </Card>
        </div>
        <div className="min-w-0 lg:col-span-3">
          <Tabs defaultValue="board">
            <TabsList>
              <TabsTrigger value="board">Board</TabsTrigger>
              <TabsTrigger value="gantt">Gantt</TabsTrigger>
              <TabsTrigger value="calendar">Calendar</TabsTrigger>
            </TabsList>
            <TabsContent value="board">
              {tasks.error ? (
                <ErrorState error={tasks.error} onRetry={() => tasks.refetch()} />
              ) : tasks.isLoading ? (
                <Skeleton className="h-64" />
              ) : (
                <>
                  <TaskBoard
                    tasks={tasks.data?.data ?? []}
                    onOpenTask={(t) => {
                      setEditing(t);
                      setTaskOpen(true);
                    }}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">Drag cards between columns to update status. Double-click a card to edit.</p>
                </>
              )}
            </TabsContent>
            <TabsContent value="gantt">
              <GanttView projectId={id} />
            </TabsContent>
            <TabsContent value="calendar">
              <CalendarView projectId={id} />
            </TabsContent>
          </Tabs>
        </div>
      </div>
      <TaskFormDialog open={taskOpen} onOpenChange={setTaskOpen} projectId={id} task={editing} />
      <SendProgressUpdateDialog projectId={id} open={updateOpen} onOpenChange={setUpdateOpen} />
    </div>
  );
}
