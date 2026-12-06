import { useState } from 'react';
import { Link as LinkIcon } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/api';
import type { Invoice } from '@/types';
import { useCreatePaymentLink } from './api';

/** "Create payment link" button; shows the Razorpay short link once created. */
export function PaymentLinkCard({ invoice }: { invoice: Invoice }) {
  const create = useCreatePaymentLink(invoice.id);
  const [shortUrl, setShortUrl] = useState<string | null>(invoice.razorpayShortUrl ?? null);

  const onCreate = async () => {
    try {
      const res = await create.mutateAsync({});
      setShortUrl(res.shortUrl);
      toast.success('Payment link created');
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  };

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" onClick={onCreate} disabled={create.isPending} className="w-full">
        <LinkIcon /> {shortUrl ? 'Recreate payment link' : 'Create payment link'}
      </Button>
      {shortUrl && (
        <div className="space-y-2 rounded border p-2 text-center text-xs">
          <a href={shortUrl} target="_blank" rel="noreferrer" className="break-all text-primary underline">
            {shortUrl}
          </a>
          <img
            alt="Payment link QR code"
            className="mx-auto h-28 w-28"
            src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(shortUrl)}`}
          />
        </div>
      )}
    </div>
  );
}
