import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getErrorMessage } from '@/lib/api';
import { useClients, useMergeClient } from './api';

/** Lets staff fold a duplicate client's projects/invoices/contacts/conversations into this one. */
export function MergeClientDialog({ open, onOpenChange, targetId, targetName }: { open: boolean; onOpenChange: (o: boolean) => void; targetId: string; targetName: string }) {
  const { data } = useClients({ pageSize: 100, sort: 'name' });
  const merge = useMergeClient(targetId);
  const [sourceId, setSourceId] = useState<string>('');

  const candidates = (data?.data ?? []).filter((c) => c.id !== targetId);

  const onConfirm = async () => {
    if (!sourceId) return;
    try {
      const result = await merge.mutateAsync(sourceId);
      toast.success(`Merged into ${targetName}`, { description: JSON.stringify(result) });
      onOpenChange(false);
      setSourceId('');
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Merge a duplicate into {targetName}</DialogTitle>
          <DialogDescription>
            Its projects, invoices, contacts and conversations move onto this client, then it is archived. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <Select value={sourceId} onValueChange={setSourceId}>
          <SelectTrigger aria-label="Duplicate client">
            <SelectValue placeholder="Select the duplicate client" />
          </SelectTrigger>
          <SelectContent>
            {candidates.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={onConfirm} disabled={!sourceId || merge.isPending}>
            Merge
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
