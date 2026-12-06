import { useMemo, useState } from 'react';
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { TASK_STATUSES, type TaskStatus } from '@logisaar/shared-types';
import { Calendar } from 'lucide-react';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/common/status-badge';
import { UserAvatar } from '@/components/common/user-avatar';
import { getErrorMessage } from '@/lib/api';
import { formatDate, humanize, isOverdue } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Task } from '@/types';
import { useMoveTask } from './api';
import { COLUMN_PREFIX, computeMove, groupByStatus } from './board-utils';

function TaskCard({ task, overlay, onOpen }: { task: Task; overlay?: boolean; onOpen?: (t: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, data: { status: task.status } });
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : { transform: CSS.Transform.toString(transform), transition }}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      onDoubleClick={() => onOpen?.(task)}
      data-testid={`task-${task.id}`}
      className={cn('cursor-grab touch-none rounded-lg border bg-card p-3 text-sm shadow-sm active:cursor-grabbing', isDragging && 'opacity-40', overlay && 'rotate-1 shadow-lg')}
    >
      <p className="font-medium leading-snug">{task.title}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <StatusBadge value={task.priority} />
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {task.dueDate && (
            <span className={cn('flex items-center gap-1', isOverdue(task.dueDate) && task.status !== 'done' && 'text-destructive')}>
              <Calendar className="h-3 w-3" />
              {formatDate(task.dueDate, 'dd MMM')}
            </span>
          )}
          {task.assignee && <UserAvatar user={task.assignee} className="h-5 w-5 text-[9px]" />}
        </div>
      </div>
    </div>
  );
}

function Column({ status, tasks, onOpen }: { status: TaskStatus; tasks: Task[]; onOpen?: (t: Task) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN_PREFIX}${status}` });
  return (
    <div className="flex w-72 shrink-0 flex-col rounded-xl bg-muted/50" aria-label={`${humanize(status)} column`}>
      <div className="flex items-center justify-between px-3 py-2.5 text-sm font-semibold">
        <span>{humanize(status)}</span>
        <span className="rounded-full bg-background px-2 text-xs font-medium text-muted-foreground">{tasks.length}</span>
      </div>
      <div ref={setNodeRef} className={cn('flex min-h-28 flex-1 flex-col gap-2 rounded-b-xl p-2 transition-colors', isOver && 'bg-accent')}>
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((t) => (
            <TaskCard key={t.id} task={t} onOpen={onOpen} />
          ))}
        </SortableContext>
      </div>
    </div>
  );
}

export function TaskBoard({ tasks, onOpenTask, readOnly }: { tasks: Task[]; onOpenTask?: (t: Task) => void; readOnly?: boolean }) {
  const move = useMoveTask();
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const columns = useMemo(() => groupByStatus(tasks, TASK_STATUSES), [tasks]);
  const active = tasks.find((t) => t.id === activeId);

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (readOnly || !e.over) return;
    const result = computeMove(tasks, TASK_STATUSES, String(e.active.id), String(e.over.id));
    if (!result) return;
    move.mutate({ id: String(e.active.id), ...result }, { onError: (err) => toast.error(getErrorMessage(err, 'Could not move task')) });
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {TASK_STATUSES.map((s) => (
          <Column key={s} status={s} tasks={columns[s]} onOpen={onOpenTask} />
        ))}
      </div>
      <DragOverlay>{active ? <TaskCard task={active} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
