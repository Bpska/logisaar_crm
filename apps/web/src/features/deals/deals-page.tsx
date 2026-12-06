import { useEffect, useMemo, useState } from 'react';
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
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { getErrorMessage } from '@/lib/api';
import { formatDate, formatINR, formatINRCompact } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { useDeals, useMoveDeal, usePipelines } from './api';
import { DealDrawer } from './deal-drawer';
import { boardForecast, columnTotals, computeDealMove, groupByStage, STAGE_PREFIX, weightedValue } from './kanban';
import type { KanbanDeal, KanbanStage } from './types';

function DealCard({ deal, overlay, onOpen }: { deal: KanbanDeal; overlay?: boolean; onOpen?: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: deal.id, data: { stageId: deal.stageId } });
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      style={overlay ? undefined : { transform: CSS.Transform.toString(transform), transition }}
      {...(overlay ? {} : attributes)}
      {...(overlay ? {} : listeners)}
      onClick={() => onOpen?.(deal.id)}
      data-testid={`deal-${deal.id}`}
      className={cn('cursor-grab touch-none space-y-2 rounded-lg border bg-card p-3 text-sm shadow-sm active:cursor-grabbing', isDragging && 'opacity-40', overlay && 'rotate-1 shadow-lg')}
    >
      <p className="font-medium leading-snug">{deal.title}</p>
      <p className="text-xs text-muted-foreground">{deal.client?.name ?? deal.lead?.name ?? '-'}</p>
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold">{formatINR(deal.valueInr)}</span>
        <span className="text-muted-foreground">{formatDate(deal.expectedClose, 'dd MMM')}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {deal.probability ?? 0}% &middot; weighted {formatINRCompact(weightedValue(deal))}
      </p>
    </div>
  );
}

function StageColumn({ stage, deals, onOpen }: { stage: KanbanStage; deals: KanbanDeal[]; onOpen: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${STAGE_PREFIX}${stage.id}` });
  const totals = columnTotals(deals);
  return (
    <div className="flex w-72 shrink-0 flex-col rounded-xl bg-muted/50" aria-label={`${stage.name} column`}>
      <div className="px-3 py-2.5" style={stage.color ? { borderTop: `3px solid ${stage.color}`, borderRadius: '0.75rem 0.75rem 0 0' } : undefined}>
        <div className="flex items-center justify-between text-sm font-semibold">
          <span>{stage.name}</span>
          <span className="rounded-full bg-background px-2 text-xs font-medium text-muted-foreground">{totals.count}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          {formatINR(totals.value)} &middot; <span title="Weighted (value x probability)">wtd {formatINR(totals.weighted)}</span>
        </p>
      </div>
      <div ref={setNodeRef} className={cn('flex min-h-28 flex-1 flex-col gap-2 rounded-b-xl p-2 transition-colors', isOver && 'bg-accent')}>
        <SortableContext items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
          {deals.map((d) => (
            <DealCard key={d.id} deal={d} onOpen={onOpen} />
          ))}
        </SortableContext>
      </div>
    </div>
  );
}

export default function DealsPage() {
  const pipelines = usePipelines();
  const [pipelineId, setPipelineId] = useState<string | undefined>();
  useEffect(() => {
    if (!pipelineId && pipelines.data?.data.length) {
      setPipelineId((pipelines.data.data.find((p) => p.isDefault) ?? pipelines.data.data[0])?.id);
    }
  }, [pipelines.data, pipelineId]);
  const deals = useDeals(pipelineId);
  const move = useMoveDeal(pipelineId);
  const can = useCan();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const pipeline = pipelines.data?.data.find((p) => p.id === pipelineId);
  const stages = useMemo<KanbanStage[]>(() => [...(pipeline?.stages ?? [])].sort((a, b) => a.position - b.position), [pipeline]);
  const list = useMemo(() => deals.data?.data ?? [], [deals.data]);
  const columns = useMemo(() => groupByStage(list, stages), [list, stages]);
  const forecast = boardForecast(list);
  const active = list.find((d) => d.id === activeId);

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    if (!can('deals:write') || !e.over) return;
    const result = computeDealMove(list, stages, String(e.active.id), String(e.over.id));
    if (!result) return;
    move.mutate({ id: String(e.active.id), ...result }, { onError: (err) => toast.error(getErrorMessage(err, 'Could not move deal')) });
  };

  return (
    <div>
      <PageHeader
        title="Deals"
        description={
          <>
            Open pipeline {formatINR(forecast.value)} &middot; weighted forecast <strong>{formatINR(forecast.weighted)}</strong> ({forecast.count} open)
          </>
        }
        actions={
          pipelines.data && pipelines.data.data.length > 1 ? (
            <Select value={pipelineId} onValueChange={setPipelineId}>
              <SelectTrigger className="w-48" aria-label="Pipeline">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pipelines.data.data.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : undefined
        }
      />
      {pipelines.error || deals.error ? (
        <ErrorState
          error={pipelines.error ?? deals.error}
          onRetry={() => {
            pipelines.refetch();
            deals.refetch();
          }}
        />
      ) : pipelines.isLoading || deals.isLoading ? (
        <Skeleton className="h-64" />
      ) : !stages.length ? (
        <EmptyState title="No pipeline configured" />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
          <div className="flex gap-3 overflow-x-auto pb-3">
            {stages.map((s) => (
              <StageColumn key={s.id} stage={s} deals={columns[s.id] ?? []} onOpen={setOpenId} />
            ))}
          </div>
          <DragOverlay>{active ? <DealCard deal={active} overlay /> : null}</DragOverlay>
        </DndContext>
      )}
      <DealDrawer dealId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
