import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { z } from 'zod';
import { toast } from 'sonner';
import { TASK_PRIORITIES, TASK_STATUSES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/common/form-field';
import { StatusBadge } from '@/components/common/status-badge';
import { UserSelect } from '@/components/common/user-select';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import type { Task } from '@/types';
import { useAddDependency, useRemoveDependency, useSaveTask, useTaskDependencies, useTasks } from './api';

/** Pick a task to depend on and add/remove dependencies. Only shown when editing an existing task. */
function DependencyPicker({ task, projectId }: { task: Task; projectId: string }) {
  const deps = useTaskDependencies(task.id);
  const siblings = useTasks({ projectId, pageSize: 100 }, true);
  const addDep = useAddDependency(task.id);
  const removeDep = useRemoveDependency(task.id);

  const dependedOnIds = new Set(deps.data?.map((d) => d.dependsOnId) ?? []);
  const candidates = (siblings.data?.data ?? []).filter((t) => t.id !== task.id && !dependedOnIds.has(t.id));

  return (
    <FormField label="Depends on">
      <div className="space-y-2">
        {(deps.data ?? []).length === 0 && <p className="text-xs text-muted-foreground">No dependencies.</p>}
        <ul className="space-y-1">
          {(deps.data ?? []).map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 rounded border px-2 py-1 text-sm">
              <span className="truncate">{d.dependsOn.title}</span>
              <div className="flex items-center gap-2">
                <StatusBadge value={d.dependsOn.status} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  aria-label={`Remove dependency on ${d.dependsOn.title}`}
                  onClick={() => removeDep.mutate(d.dependsOnId, { onError: (e) => toast.error(getErrorMessage(e)) })}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {candidates.length > 0 && (
          <Select
            value=""
            onValueChange={(id) => addDep.mutate(id, { onError: (e) => toast.error(getErrorMessage(e)) })}
          >
            <SelectTrigger aria-label="Add dependency">
              <SelectValue placeholder="Add a dependency..." />
            </SelectTrigger>
            <SelectContent>
              {candidates.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </FormField>
  );
}

const schema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(200),
  description: z.string().max(4000).optional(),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().optional(),
});
type Values = z.infer<typeof schema>;

export function TaskFormDialog({ open, onOpenChange, projectId, task }: { open: boolean; onOpenChange: (o: boolean) => void; projectId: string; task?: Task | null }) {
  const save = useSaveTask(task?.id);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { title: '', status: 'todo', priority: 'medium', assigneeId: null, dueDate: '' } });

  useEffect(() => {
    if (open)
      reset({
        title: task?.title ?? '',
        description: task?.description ?? '',
        status: task?.status ?? 'todo',
        priority: task?.priority ?? 'medium',
        assigneeId: task?.assigneeId ?? null,
        dueDate: task?.dueDate ? task.dueDate.slice(0, 10) : '',
      });
  }, [open, task, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        projectId,
        title: v.title,
        description: v.description || null,
        status: v.status,
        priority: v.priority,
        assigneeId: v.assigneeId ?? null,
        dueDate: v.dueDate ? new Date(v.dueDate).toISOString() : null,
      });
      toast.success(task ? 'Task updated' : 'Task created');
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{task ? 'Edit task' : 'New task'}</DialogTitle>
          <DialogDescription>Tasks appear on the project board.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="Title" htmlFor="task-title" error={errors.title?.message}>
            <Input id="task-title" {...register('title')} />
          </FormField>
          <FormField label="Description" htmlFor="task-desc">
            <Textarea id="task-desc" rows={3} {...register('description')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Status">
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger aria-label="Status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {humanize(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label="Priority">
              <Controller
                control={control}
                name="priority"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger aria-label="Priority">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_PRIORITIES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {humanize(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label="Assignee">
              <Controller control={control} name="assigneeId" render={({ field }) => <UserSelect value={field.value} onChange={field.onChange} />} />
            </FormField>
            <FormField label="Due date" htmlFor="task-due">
              <Input id="task-due" type="date" {...register('dueDate')} />
            </FormField>
          </div>
          {task && <DependencyPicker task={task} projectId={projectId} />}
          {task?.incompleteDependencies && task.incompleteDependencies.length > 0 && (
            <p className="text-xs text-warning">Blocked by incomplete: {task.incompleteDependencies.join(', ')}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {task ? 'Save' : 'Create task'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
