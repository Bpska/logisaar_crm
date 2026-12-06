import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { RichTextEditor } from '@/components/common/rich-text-editor';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, fullName } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useCreateNote, useDeleteNote, useNotes } from './api';

/** Reusable notes timeline for one record (client, lead, project, ...). */
export function NotesPanel({ entityType, entityId }: { entityType: string; entityId: string }) {
  const { data, isLoading, error, refetch } = useNotes(entityType, entityId);
  const create = useCreateNote(entityType, entityId);
  const remove = useDeleteNote(entityType, entityId);
  const can = useCan();
  const [draft, setDraft] = useState('');
  const canWrite = can('notes:write');

  const submit = async () => {
    if (!draft.trim()) return;
    try {
      await create.mutateAsync(draft);
      setDraft('');
      toast.success('Note added');
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {canWrite && (
          <div className="space-y-2">
            <RichTextEditor value={draft} onChange={setDraft} placeholder="Add a note..." />
            <div className="flex justify-end">
              <Button size="sm" onClick={submit} disabled={!draft.trim() || create.isPending}>
                Add note
              </Button>
            </div>
          </div>
        )}
        {isLoading ? (
          <Skeleton className="h-24" />
        ) : !data || data.data.length === 0 ? (
          <EmptyState title="No notes yet" description="Notes you add here are visible to your team." />
        ) : (
          <ul className="divide-y">
            {data.data.map((n) => (
              <li key={n.id} className="py-3">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {fullName(n.author) || 'System'} &middot; {formatDateTime(n.createdAt)}
                  </span>
                  {canWrite && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs"
                      onClick={() => remove.mutate(n.id, { onError: (e) => toast.error(getErrorMessage(e)) })}
                    >
                      Delete
                    </Button>
                  )}
                </div>
                {/* Note bodies are authored by the team via TipTap; safe to render as HTML. */}
                <div className="prose prose-sm mt-1 max-w-none" dangerouslySetInnerHTML={{ __html: n.body }} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
