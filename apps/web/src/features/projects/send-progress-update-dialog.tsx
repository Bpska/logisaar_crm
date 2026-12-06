import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/common/form-field';
import { getErrorMessage } from '@/lib/api';
import { useApproveWeeklyUpdate, useDraftWeeklyUpdate, useSendWeeklyUpdate } from './api';

type Channel = 'email' | 'whatsapp' | 'both';

/** "Send progress update" button's dialog: draft (stub AI) -> edit -> approve -> send by email/WhatsApp/both. */
export function SendProgressUpdateDialog({ projectId, open, onOpenChange }: { projectId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const draftMut = useDraftWeeklyUpdate(projectId);
  const approveMut = useApproveWeeklyUpdate(projectId);
  const sendMut = useSendWeeklyUpdate(projectId);

  const [draftId, setDraftId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [approved, setApproved] = useState(false);
  const [channel, setChannel] = useState<Channel>('email');

  useEffect(() => {
    if (!open) return;
    setDraftId(null);
    setContent('');
    setApproved(false);
    setChannel('email');
    draftMut.mutate(undefined, {
      onSuccess: (d) => {
        setDraftId(d.id);
        setContent(d.content);
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  }, [open]);

  const approveAndSend = async () => {
    if (!draftId) return;
    try {
      if (!approved) {
        await approveMut.mutateAsync(draftId);
        setApproved(true);
      }
      await sendMut.mutateAsync({ draftId, channel });
      toast.success('Progress update sent');
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  const busy = draftMut.isPending || approveMut.isPending || sendMut.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Send progress update</DialogTitle>
          <DialogDescription>AI-drafted from progress, milestones and risk. Review and edit before sending.</DialogDescription>
        </DialogHeader>
        {draftMut.isPending && !draftId ? (
          <Skeleton className="h-40" />
        ) : (
          <div className="space-y-4">
            <FormField label="Message">
              <Textarea rows={10} value={content} onChange={(e) => setContent(e.target.value)} aria-label="Weekly update content" />
            </FormField>
            <FormField label="Send via">
              <Select value={channel} onValueChange={(v) => setChannel(v as Channel)}>
                <SelectTrigger aria-label="Channel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="both">Both</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={approveAndSend} disabled={busy || !draftId}>
            Approve &amp; send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
