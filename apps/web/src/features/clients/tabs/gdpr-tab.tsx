import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { api, API_URL, getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

interface GdprDeleteResult {
  retentionNote: string;
  counts: Record<string, number>;
}

/** GDPR/DPDP data-subject access & erasure for this client. See the API's Swagger description
 * for the full retention trade-off: invoices/payments are kept for Indian tax-law compliance. */
export function GdprTab({ clientId, clientName }: { clientId: string; clientName: string }) {
  const [reason, setReason] = useState('');
  const [result, setResult] = useState<GdprDeleteResult | null>(null);

  const exportData = async () => {
    try {
      const res = await fetch(`${API_URL}/clients/${clientId}/gdpr-export`, {
        headers: { Authorization: `Bearer ${useAuthStore.getState().accessToken ?? ''}` },
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${clientName.replace(/\s+/g, '-').toLowerCase()}-gdpr-export.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error(getErrorMessage(e, 'Export failed'));
    }
  };

  const del = useMutation({
    mutationFn: () => api.post<GdprDeleteResult>(`/clients/${clientId}/gdpr-delete`, { confirm: true, reason }),
    onSuccess: (res) => {
      setResult(res);
      toast.success('Personal data deleted');
    },
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  const onDelete = () => {
    if (!reason.trim()) {
      toast.error('A reason is required for the audit trail');
      return;
    }
    if (!window.confirm(`Permanently erase ${clientName}'s personal data? This cannot be undone. Invoices and payments are retained.`)) return;
    del.mutate();
  };

  return (
    <div className="grid max-w-3xl gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Data-subject export</CardTitle>
          <CardDescription>Every record linked to this client (contacts, projects, conversations, invoices, files, notes) as one JSON file.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void exportData()}>
            <Download className="mr-1 h-4 w-4" /> Download export
          </Button>
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-destructive">
            <ShieldAlert className="h-4 w-4" /> Erase personal data
          </CardTitle>
          <CardDescription>
            Hard-deletes contacts, conversations/messages, notes and files, and anonymizes the client record. Invoices and payments are
            retained unmodified — Indian tax law requires books of account and tax invoices to be kept regardless of this request.
            Irreversible.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for this deletion (kept in the audit trail)" rows={2} />
          <Button variant="destructive" disabled={del.isPending} onClick={onDelete}>
            {del.isPending ? 'Deleting…' : 'Erase personal data'}
          </Button>
          {result && (
            <div className="rounded-md border bg-muted/40 p-3 text-xs">
              <p className="mb-1 font-medium">{result.retentionNote}</p>
              <p className="text-muted-foreground">
                Deleted: {Object.entries(result.counts).map(([k, v]) => `${v} ${k}`).join(', ')}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
