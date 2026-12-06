import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PaginatedResponse, TaskStatus } from '@logisaar/shared-types';
import { api } from '@/lib/api';
import { listResource, type ListParams } from '@/lib/list';
import type { CalendarData, GanttData, Milestone, Project, Service, Task, TaskComment, TaskDependency, WeeklyUpdateDraft } from '@/types';

export const projectKeys = {
  all: ['projects'] as const,
  list: (p?: ListParams) => ['projects', 'list', p] as const,
  detail: (id: string) => ['projects', 'detail', id] as const,
  milestones: (id: string) => ['projects', 'milestones', id] as const,
  gantt: (id: string) => ['projects', 'gantt', id] as const,
  calendar: (id: string, month?: string) => ['projects', 'calendar', id, month] as const,
  weeklyUpdates: (id: string) => ['projects', 'weekly-update', id] as const,
};
export const taskKeys = {
  all: ['tasks'] as const,
  list: (p?: ListParams) => ['tasks', 'list', p] as const,
  comments: (id: string) => ['tasks', 'comments', id] as const,
};

export const useProjects = (params: ListParams) =>
  useQuery({ queryKey: projectKeys.list(params), queryFn: () => listResource<Project>('/projects', params), placeholderData: keepPreviousData });

export const useProject = (id: string | undefined) =>
  useQuery({ queryKey: projectKeys.detail(id ?? ''), queryFn: () => api.get<Project>(`/projects/${id}`), enabled: !!id });

export function useSaveProject(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<Project>) => (id ? api.patch<Project>(`/projects/${id}`, input) : api.post<Project>('/projects', input)),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectKeys.all }),
  });
}

export const useMilestones = (projectId: string | undefined) =>
  useQuery({
    queryKey: projectKeys.milestones(projectId ?? ''),
    queryFn: () => listResource<Milestone>(`/projects/${projectId}/milestones`, { pageSize: 100, sort: 'dueDate' }),
    enabled: !!projectId,
  });

export function useCreateMilestone(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; dueDate?: string | null }) => api.post<Milestone>(`/projects/${projectId}/milestones`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectKeys.milestones(projectId) }),
  });
}

export const useServices = () =>
  useQuery({ queryKey: ['services'], queryFn: () => listResource<Service>('/services', { pageSize: 100 }), staleTime: 10 * 60_000 });

// ----- risk / gantt / calendar ---------------------------------------------

export function useRecalculateRisk(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<Project>(`/projects/${id}/recalculate-risk`),
    onSuccess: (data) => qc.setQueryData(projectKeys.detail(id), data),
  });
}

export const useGantt = (id: string | undefined) =>
  useQuery({ queryKey: projectKeys.gantt(id ?? ''), queryFn: () => api.get<GanttData>(`/projects/${id}/gantt`), enabled: !!id });

export const useProjectCalendar = (id: string | undefined, month: string) =>
  useQuery({
    queryKey: projectKeys.calendar(id ?? '', month),
    queryFn: () => api.get<CalendarData>(`/projects/${id}/calendar`, { month }),
    enabled: !!id,
  });

// ----- weekly update (AI-drafted, approved, sent) --------------------------

export const useWeeklyUpdates = (id: string | undefined) =>
  useQuery({
    queryKey: projectKeys.weeklyUpdates(id ?? ''),
    queryFn: () => api.get<WeeklyUpdateDraft[]>(`/projects/${id}/weekly-update`),
    enabled: !!id,
  });

export function useDraftWeeklyUpdate(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<WeeklyUpdateDraft>(`/projects/${id}/weekly-update/draft`),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectKeys.weeklyUpdates(id) }),
  });
}

export function useApproveWeeklyUpdate(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (draftId: string) => api.post<WeeklyUpdateDraft>(`/projects/${id}/weekly-update/${draftId}/approve`),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectKeys.weeklyUpdates(id) }),
  });
}

export function useSendWeeklyUpdate(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ draftId, channel }: { draftId: string; channel: 'email' | 'whatsapp' | 'both' }) =>
      api.post<WeeklyUpdateDraft>(`/projects/${id}/weekly-update/${draftId}/send`, { channel }),
    onSuccess: () => qc.invalidateQueries({ queryKey: projectKeys.weeklyUpdates(id) }),
  });
}

// ----- task dependencies ----------------------------------------------------

export const useTaskDependencies = (taskId: string | undefined) =>
  useQuery({
    queryKey: ['tasks', 'dependencies', taskId],
    queryFn: () => api.get<TaskDependency[]>(`/tasks/${taskId}/dependencies`),
    enabled: !!taskId,
  });

export function useAddDependency(taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dependsOnId: string) => api.post<TaskDependency>(`/tasks/${taskId}/dependencies/${dependsOnId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks', 'dependencies', taskId] });
      qc.invalidateQueries({ queryKey: taskKeys.all });
    },
  });
}

export function useRemoveDependency(taskId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dependsOnId: string) => api.delete(`/tasks/${taskId}/dependencies/${dependsOnId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks', 'dependencies', taskId] });
      qc.invalidateQueries({ queryKey: taskKeys.all });
    },
  });
}

// ----- tasks -----
export const useTasks = (params: ListParams, enabled = true) =>
  useQuery({ queryKey: taskKeys.list(params), queryFn: () => listResource<Task>('/tasks', params), placeholderData: keepPreviousData, enabled });

export function useSaveTask(id?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<Task>) => (id ? api.patch<Task>(`/tasks/${id}`, input) : api.post<Task>('/tasks', input)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: taskKeys.all });
      qc.invalidateQueries({ queryKey: projectKeys.all });
    },
  });
}

/** Compute the float position for inserting at `index` in a column (neighbour average). */
export function positionAt(column: Task[], index: number): number {
  const before = column[index - 1]?.position;
  const after = column[index]?.position;
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return (after as number) - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

/** Move a task between / within Kanban columns with an optimistic cache update. */
export function useMoveTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, position }: { id: string; status: TaskStatus; position: number }) =>
      api.patch<Task>(`/tasks/${id}/move`, { status, position }),
    onMutate: async ({ id, status, position }) => {
      await qc.cancelQueries({ queryKey: taskKeys.all });
      const snapshots = qc.getQueriesData<PaginatedResponse<Task>>({ queryKey: ['tasks', 'list'] });
      for (const [key, data] of snapshots) {
        if (!data) continue;
        qc.setQueryData<PaginatedResponse<Task>>(key, {
          ...data,
          data: data.data.map((t) => (t.id === id ? { ...t, status, position } : t)),
        });
      }
      return { snapshots };
    },
    onError: (_e, _v, ctx) => ctx?.snapshots.forEach(([key, data]) => qc.setQueryData(key, data)),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: taskKeys.all });
      qc.invalidateQueries({ queryKey: projectKeys.all });
    },
  });
}

export const useTaskComments = (id: string | undefined) =>
  useQuery({
    queryKey: taskKeys.comments(id ?? ''),
    queryFn: () => listResource<TaskComment>(`/tasks/${id}/comments`, { pageSize: 100, sort: 'createdAt' }),
    enabled: !!id,
  });

export function useAddTaskComment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post<TaskComment>(`/tasks/${id}/comments`, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: taskKeys.comments(id) }),
  });
}
