import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/common/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, getErrorMessage } from '@/lib/api';
import { listResource } from '@/lib/list';
import { useCan } from '@/lib/permissions';
import type { Pipeline } from '@/types';

const usePipelinesAdmin = () => useQuery({ queryKey: ['pipelines', 'admin'], queryFn: () => listResource<Pipeline>('/pipelines', { pageSize: 50 }) });

function useReorderStages(pipelineId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (stageIds: string[]) => api.put<Pipeline>(`/pipelines/${pipelineId}/stages/order`, { stageIds }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pipelines'] }),
  });
}

function useAddStage(pipelineId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: { name: string; probability?: number }) => api.post(`/pipelines/${pipelineId}/stages`, dto),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pipelines'] }),
  });
}

function useRenameStage(pipelineId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ stageId, name }: { stageId: string; name: string }) => api.patch(`/pipelines/${pipelineId}/stages/${stageId}`, { name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pipelines'] }),
  });
}

function useRemoveStage(pipelineId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (stageId: string) => api.delete(`/pipelines/${pipelineId}/stages/${stageId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pipelines'] }),
  });
}

function useCreatePipeline() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.post<Pipeline>('/pipelines', { name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pipelines'] }),
  });
}

function StageRow({ pipeline, stage, index, canEdit }: { pipeline: Pipeline; stage: Pipeline['stages'][number]; index: number; canEdit: boolean }) {
  const reorder = useReorderStages(pipeline.id);
  const rename = useRenameStage(pipeline.id);
  const remove = useRemoveStage(pipeline.id);
  const [name, setName] = useState(stage.name);
  const ids = pipeline.stages.map((s) => s.id);

  const move = (delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= ids.length) return;
    const next = [...ids];
    const a = next[index];
    const b = next[to];
    if (!a || !b) return;
    next[index] = b;
    next[to] = a;
    reorder.mutate(next, { onError: (e) => toast.error(getErrorMessage(e)) });
  };

  return (
    <div className="flex items-center gap-2 rounded-md border p-2">
      <div className="flex flex-col">
        <Button variant="ghost" size="icon" className="h-5 w-6" disabled={!canEdit || index === 0} onClick={() => move(-1)}>
          <ArrowUp className="h-3 w-3" />
        </Button>
        <Button variant="ghost" size="icon" className="h-5 w-6" disabled={!canEdit || index === ids.length - 1} onClick={() => move(1)}>
          <ArrowDown className="h-3 w-3" />
        </Button>
      </div>
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          if (name.trim() && name !== stage.name) rename.mutate({ stageId: stage.id, name: name.trim() }, { onError: (e) => toast.error(getErrorMessage(e)) });
        }}
        disabled={!canEdit}
        className="h-8 max-w-[220px]"
      />
      {stage.probability != null && <Badge variant="secondary">{stage.probability}%</Badge>}
      {stage.isWon && <Badge className="bg-emerald-600">Won</Badge>}
      {stage.isLost && <Badge variant="destructive">Lost</Badge>}
      {canEdit && (
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={() => {
            if (!window.confirm(`Delete the "${stage.name}" stage? Deals must not be in it.`)) return;
            remove.mutate(stage.id, { onError: (e) => toast.error(getErrorMessage(e)) });
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

function PipelineCard({ pipeline, canEdit }: { pipeline: Pipeline; canEdit: boolean }) {
  const addStage = useAddStage(pipeline.id);
  const [newStage, setNewStage] = useState('');
  const sorted = [...pipeline.stages].sort((a, b) => a.position - b.position);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {pipeline.name}
          {pipeline.isDefault && <Badge variant="secondary">Default</Badge>}
        </CardTitle>
        <CardDescription>Drag isn't available here — use the arrows to reorder stages.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {sorted.map((stage, i) => (
          <StageRow key={stage.id} pipeline={pipeline} stage={stage} index={i} canEdit={canEdit} />
        ))}
        {canEdit && (
          <div className="flex gap-2 pt-2">
            <Input value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder="New stage name" className="h-8 max-w-[220px]" />
            <Button
              size="sm"
              variant="outline"
              disabled={!newStage.trim() || addStage.isPending}
              onClick={() => {
                addStage.mutate({ name: newStage.trim() }, { onSuccess: () => setNewStage(''), onError: (e) => toast.error(getErrorMessage(e)) });
              }}
            >
              <Plus className="mr-1 h-3.5 w-3.5" /> Add stage
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function PipelineEditor() {
  const can = useCan();
  const canEdit = can('deals:write');
  const { data, isLoading, error, refetch } = usePipelinesAdmin();
  const createPipeline = useCreatePipeline();
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-96 max-w-3xl" />;

  return (
    <div className="max-w-3xl space-y-4">
      {data?.data.map((p) => (
        <PipelineCard key={p.id} pipeline={p} canEdit={canEdit} />
      ))}
      {canEdit &&
        (open ? (
          <div className="flex items-center gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Pipeline name" className="max-w-xs" autoFocus />
            <Button
              disabled={!name.trim() || createPipeline.isPending}
              onClick={() => {
                createPipeline.mutate(name.trim(), {
                  onSuccess: () => {
                    toast.success('Pipeline created with default stages');
                    setName('');
                    setOpen(false);
                  },
                  onError: (e) => toast.error(getErrorMessage(e)),
                });
              }}
            >
              Create
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="outline" onClick={() => setOpen(true)}>
            <Plus className="mr-1 h-4 w-4" /> New pipeline
          </Button>
        ))}
    </div>
  );
}
