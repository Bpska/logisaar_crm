import type { TaskStatus } from '@logisaar/shared-types';
import type { Task } from '@/types';
import { positionAt } from './api';

export const COLUMN_PREFIX = 'col:';

export function groupByStatus(tasks: Task[], statuses: readonly TaskStatus[]): Record<TaskStatus, Task[]> {
  const out = Object.fromEntries(statuses.map((s) => [s, [] as Task[]])) as Record<TaskStatus, Task[]>;
  for (const t of [...tasks].sort((a, b) => a.position - b.position)) out[t.status]?.push(t);
  return out;
}

/**
 * Work out the new status + fractional position for a dragged task.
 * `overId` is either another task id or a column id (`col:<status>`).
 * Returns null when nothing changes.
 */
export function computeMove(
  tasks: Task[],
  statuses: readonly TaskStatus[],
  activeId: string,
  overId: string,
): { status: TaskStatus; position: number } | null {
  const active = tasks.find((t) => t.id === activeId);
  if (!active || activeId === overId) return null;
  const columns = groupByStatus(tasks, statuses);

  let status: TaskStatus;
  let index: number;
  if (overId.startsWith(COLUMN_PREFIX)) {
    status = overId.slice(COLUMN_PREFIX.length) as TaskStatus;
    index = columns[status].filter((t) => t.id !== activeId).length;
  } else {
    const over = tasks.find((t) => t.id === overId);
    if (!over) return null;
    status = over.status;
    const withoutActive = columns[status].filter((t) => t.id !== activeId);
    index = withoutActive.findIndex((t) => t.id === overId);
    if (status === active.status) {
      const from = columns[status].findIndex((t) => t.id === activeId);
      const to = columns[status].findIndex((t) => t.id === overId);
      if (from < to) index += 1; // dragging downwards lands after the target
    }
  }
  const target = columns[status].filter((t) => t.id !== activeId);
  if (status === active.status && target.findIndex((_, i) => i === index) === columns[status].findIndex((t) => t.id === activeId)) {
    // same slot: no change
    const cur = columns[status].findIndex((t) => t.id === activeId);
    if (cur === index) return null;
  }
  return { status, position: positionAt(target, index) };
}
