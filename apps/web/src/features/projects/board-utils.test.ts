import { describe, expect, it } from 'vitest';
import { TASK_STATUSES } from '@logisaar/shared-types';
import type { Task } from '@/types';
import { computeMove } from './board-utils';

const t = (id: string, status: Task['status'], position: number): Task => ({
  id,
  title: id,
  projectId: 'p',
  status,
  priority: 'medium',
  position,
  createdAt: '2026-01-01',
});

const tasks = [t('a', 'todo', 1000), t('b', 'todo', 2000), t('c', 'todo', 3000), t('d', 'in_progress', 1000)];

describe('computeMove', () => {
  it('drops onto an empty column at position 1000', () => {
    expect(computeMove(tasks, TASK_STATUSES, 'a', 'col:done')).toEqual({ status: 'done', position: 1000 });
  });
  it('appends when dropped on a non-empty column', () => {
    expect(computeMove(tasks, TASK_STATUSES, 'a', 'col:in_progress')).toEqual({ status: 'in_progress', position: 2000 });
  });
  it('inserts before the hovered card in another column', () => {
    expect(computeMove(tasks, TASK_STATUSES, 'a', 'd')).toEqual({ status: 'in_progress', position: 0 });
  });
  it('reorders downwards within a column (lands after target)', () => {
    expect(computeMove(tasks, TASK_STATUSES, 'a', 'b')).toEqual({ status: 'todo', position: 2500 });
  });
  it('reorders upwards within a column (lands before target)', () => {
    expect(computeMove(tasks, TASK_STATUSES, 'c', 'a')).toEqual({ status: 'todo', position: 0 });
  });
  it('returns null for no-ops', () => {
    expect(computeMove(tasks, TASK_STATUSES, 'a', 'a')).toBeNull();
    expect(computeMove(tasks, TASK_STATUSES, 'zzz', 'col:todo')).toBeNull();
  });
});
