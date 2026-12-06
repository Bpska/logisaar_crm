import { useState } from 'react';
import { Archive, Tag as TagIcon, UserCog } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UserSelect } from '@/components/common/user-select';
import { useAllTags } from '@/features/tags/api';
import { getErrorMessage } from '@/lib/api';
import { useBulkClientAction } from './api';

/** Floating toolbar shown when one or more client rows are selected. */
export function BulkActionsToolbar({ selectedIds, onDone }: { selectedIds: string[]; onDone: () => void }) {
  const bulk = useBulkClientAction();
  const { data: tags } = useAllTags();
  const [dialog, setDialog] = useState<'assign' | 'tag' | null>(null);
  const [accountManagerId, setAccountManagerId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string>('');

  if (selectedIds.length === 0) return null;

  const run = async (action: 'assign' | 'tag' | 'archive', payload?: { accountManagerId?: string; tagId?: string }) => {
    try {
      const result = await bulk.mutateAsync({ ids: selectedIds, action, payload });
      toast.success(`${result.succeeded}/${result.requested} client(s) updated`);
      if (result.failed.length) toast.error(`${result.failed.length} failed`);
      onDone();
      setDialog(null);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  return (
    <>
      <div className="mb-4 flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2">
        <span className="text-sm font-medium">{selectedIds.length} selected</span>
        <Button variant="outline" size="sm" onClick={() => setDialog('assign')}>
          <UserCog /> Assign
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDialog('tag')}>
          <TagIcon /> Tag
        </Button>
        <Button variant="outline" size="sm" onClick={() => run('archive')}>
          <Archive /> Archive
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          Clear
        </Button>
      </div>

      <Dialog open={dialog === 'assign'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign account manager</DialogTitle>
          </DialogHeader>
          <UserSelect value={accountManagerId} onChange={setAccountManagerId} allowNone={false} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button disabled={!accountManagerId || bulk.isPending} onClick={() => accountManagerId && run('assign', { accountManagerId })}>
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === 'tag'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add tag</DialogTitle>
          </DialogHeader>
          <Select value={tagId} onValueChange={setTagId}>
            <SelectTrigger aria-label="Tag">
              <SelectValue placeholder="Select a tag" />
            </SelectTrigger>
            <SelectContent>
              {tags?.data.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button disabled={!tagId || bulk.isPending} onClick={() => tagId && run('tag', { tagId })}>
              Apply
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
