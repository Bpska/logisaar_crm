import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DndContext, DragOverlay, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { LEAD_STATUSES, type LeadStatus } from '@logisaar/shared-types';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import { UserAvatar } from '@/components/common/user-avatar';
import type { Lead } from '@/types';
import { useUpdateLeadStatus } from './api';

function LeadCard({ lead, overlay }: { lead: Lead; overlay?: boolean }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id, data: { status: lead.status } });
  return (
    <div
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : listeners)}
      {...(overlay ? {} : attributes)}
      className={cn('cursor-grab touch-none rounded-lg border bg-card p-3 shadow-sm active:cursor-grabbing', isDragging && 'opacity-40', overlay && 'rotate-2 shadow-lg')}
    >
      <Link to={`/leads/${lead.id}`} className="block truncate text-sm font-medium hover:underline" onPointerDown={(e) => e.stopPropagation()}>
        {lead.name}
      </Link>
      {lead.companyName && <p className="truncate text-xs text-muted-foreground">{lead.companyName}</p>}
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{humanize(lead.source)}</span>
        <div className="flex items-center gap-1.5">
          <span>{lead.score}</span>
          {lead.owner && <UserAvatar user={lead.owner} className="h-5 w-5 text-[9px]" />}
        </div>
      </div>
    </div>
  );
}

function Column({ status, leads }: { status: LeadStatus; leads: Lead[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div className="flex w-64 shrink-0 flex-col rounded-xl bg-muted/50">
      <div className="flex items-center justify-between px-3 py-2.5 text-sm font-semibold">
        <span>{humanize(status)}</span>
        <span className="rounded-full bg-background px-2 text-xs font-medium text-muted-foreground">{leads.length}</span>
      </div>
      <div ref={setNodeRef} className={cn('flex min-h-24 flex-1 flex-col gap-2 rounded-b-xl p-2 transition-colors', isOver && 'bg-accent')}>
        {leads.map((l) => (
          <LeadCard key={l.id} lead={l} />
        ))}
      </div>
    </div>
  );
}

export function LeadKanban({ leads }: { leads: Lead[] }) {
  const update = useUpdateLeadStatus();
  const [activeId, setActiveId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }));
  const active = leads.find((l) => l.id === activeId);

  const onDragStart = (e: DragStartEvent) => setActiveId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const target = e.over?.id as LeadStatus | undefined;
    const lead = leads.find((l) => l.id === e.active.id);
    if (!target || !lead || lead.status === target) return;
    update.mutate({ id: lead.id, status: target }, { onError: (err) => toast.error(getErrorMessage(err, 'Could not update status')) });
  };

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveId(null)}>
      <div className="flex gap-3 overflow-x-auto pb-3">
        {LEAD_STATUSES.map((s) => (
          <Column key={s} status={s} leads={leads.filter((l) => l.status === s)} />
        ))}
      </div>
      <DragOverlay>{active ? <LeadCard lead={active} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}
