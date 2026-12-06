import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getErrorMessage } from '@/lib/api';
import { useCan } from '@/lib/permissions';
import { useAllTags, useAttachTag, useCreateTag, useDetachTag, useEntityTags } from './api';

/** Tag chips for one record, with a popover to attach an existing tag or create a new one. */
export function TagChips({ entityType, entityId }: { entityType: string; entityId: string }) {
  const { data: tags } = useEntityTags(entityType, entityId);
  const { data: allTags } = useAllTags();
  const attach = useAttachTag(entityType, entityId);
  const detach = useDetachTag(entityType, entityId);
  const createTag = useCreateTag();
  const can = useCan();
  const canWrite = can('notes:write');
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const attached = new Set((tags ?? []).map((t) => t.id));
  const suggestions = (allTags?.data ?? []).filter((t) => !attached.has(t.id) && t.name.toLowerCase().includes(search.toLowerCase()));
  const exactMatch = (allTags?.data ?? []).some((t) => t.name.toLowerCase() === search.trim().toLowerCase());

  const handleCreate = async () => {
    const name = search.trim();
    if (!name) return;
    try {
      const tag = await createTag.mutateAsync({ name });
      await attach.mutateAsync(tag.id);
      setSearch('');
      setOpen(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {(tags ?? []).map((t) => (
        <Badge key={t.id} variant="secondary" className="gap-1" style={t.color ? { borderColor: t.color } : undefined}>
          {t.name}
          {canWrite && (
            <button type="button" aria-label={`Remove ${t.name}`} onClick={() => detach.mutate(t.id, { onError: (e) => toast.error(getErrorMessage(e)) })}>
              <X className="h-3 w-3" />
            </button>
          )}
        </Badge>
      ))}
      {canWrite && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-6 gap-1 px-2 text-xs">
              <Plus className="h-3 w-3" /> Tag
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-56 p-2" align="start">
            <Input autoFocus placeholder="Search or create..." value={search} onChange={(e) => setSearch(e.target.value)} className="mb-2 h-8" />
            <div className="max-h-40 space-y-0.5 overflow-y-auto">
              {suggestions.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-accent"
                  onClick={() => {
                    attach.mutate(t.id, { onError: (e) => toast.error(getErrorMessage(e)) });
                    setSearch('');
                    setOpen(false);
                  }}
                >
                  {t.name}
                </button>
              ))}
              {search.trim() && !exactMatch && (
                <button type="button" className="block w-full rounded px-2 py-1 text-left text-sm text-primary hover:bg-accent" onClick={handleCreate}>
                  Create "{search.trim()}"
                </button>
              )}
              {suggestions.length === 0 && !search.trim() && <p className="px-2 py-1 text-xs text-muted-foreground">Type to search or create a tag.</p>}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
