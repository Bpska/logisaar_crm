import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/common/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusBadge } from '@/components/common/status-badge';
import { api, getErrorMessage } from '@/lib/api';
import { useCan } from '@/lib/permissions';

interface WhatsappStatus {
  configured: boolean;
  source: 'integration' | 'env' | null;
  phoneNumberId: string | null;
}

const useWhatsappStatus = () => useQuery({ queryKey: ['comms', 'whatsapp-status'], queryFn: () => api.get<WhatsappStatus>('/comms/whatsapp/status') });

export function WhatsappPanel() {
  const can = useCan();
  const { data, isLoading, error, refetch } = useWhatsappStatus();
  const [to, setTo] = useState('');
  const [text, setText] = useState('This is a test message from Logisaar CRM.');
  const send = useMutation({
    mutationFn: () => api.post('/comms/whatsapp/send', { to, text }),
    onSuccess: () => toast.success('Test message queued'),
    onError: (e) => toast.error(getErrorMessage(e)),
  });

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-40 max-w-xl" />;

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Outbound WhatsApp</CardTitle>
        <CardDescription>Meta WhatsApp Cloud API, via a connected integration or the WHATSAPP_* environment variables.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <p className="text-sm font-medium">{data?.source === 'integration' ? 'Connected integration' : data?.source === 'env' ? 'Environment variables' : 'Not configured'}</p>
            {data?.phoneNumberId && <p className="text-xs text-muted-foreground">Phone number ID: {data.phoneNumberId}</p>}
          </div>
          <StatusBadge value={data?.configured ? 'active' : 'paused'} />
        </div>
        {!data?.configured && (
          <p className="text-xs text-muted-foreground">
            Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID, or connect a whatsapp_cloud integration, to enable sending.
          </p>
        )}
        {can('comms:write') && data?.configured && (
          <div className="space-y-2 border-t pt-3">
            <p className="text-sm font-medium">Send a test message</p>
            <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Recipient phone (e.g. 9437000000)" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message text" />
            <p className="text-xs text-muted-foreground">Free-form text only delivers inside the 24h customer-service window; otherwise use an approved template.</p>
            <Button size="sm" disabled={!to.trim() || send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? 'Sending…' : 'Send test message'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
