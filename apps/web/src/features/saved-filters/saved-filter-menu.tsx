import { useState } from 'react';
import { ChevronDown, Save, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { getErrorMessage } from '@/lib/api';
import { useDeleteSavedFilter, useSavedFilters, useSaveFilter } from './api';

/**
 * Save the current list filters (query params) under a name, and restore them later.
 * `currentQuery` should be the resource's current filter/sort/search state; `onApply`
 * is called with a saved filter's stored query to restore it.
 */
export function SavedFilterMenu({
  resource,
  currentQuery,
  onApply,
}: {
  resource: string;
  currentQuery: Record<string, unknown>;
  onApply: (query: Record<string, unknown>) => void;
}) {
  const { data } = useSavedFilters(resource);
  const save = useSaveFilter(resource);
  const remove = useDeleteSavedFilter(resource);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  const handleSave = async () => {
    if (!name.trim()) return;
    try {
      await save.mutateAsync({ name: name.trim(), query: currentQuery });
      setName('');
      setOpen(false);
      toast.success('Filter saved');
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  return (
    <div className="flex items-center gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1">
            <Star className="h-4 w-4" /> Saved filters <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {(data?.data.length ?? 0) === 0 && <div className="px-2 py-1.5 text-sm text-muted-foreground">No saved filters yet</div>}
          {data?.data.map((f) => (
            <DropdownMenuItem key={f.id} className="flex items-center justify-between gap-2" onSelect={() => onApply(f.query)}>
              <span className="truncate">{f.name}</span>
              <button
                type="button"
                aria-label={`Delete ${f.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  remove.mutate(f.id, { onError: (err) => toast.error(getErrorMessage(err)) });
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" />
              </button>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="gap-1">
            <Save className="h-4 w-4" /> Save current
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 space-y-2" align="start">
          <Input placeholder="Filter name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="sm" className="w-full" onClick={handleSave} disabled={!name.trim() || save.isPending}>
            Save
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
