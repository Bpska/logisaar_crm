import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { InvoiceTable } from '@/features/invoices/invoice-table';
import { useInvoices } from '@/features/invoices/api';

export function ClientInvoicesTab({ clientId }: { clientId: string }) {
  const { data, isLoading, error, refetch } = useInvoices({ clientId, pageSize: 50, sort: '-issueDate' });
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-40" />;
  if (!data?.data.length) return <EmptyState title="No invoices" description="Invoices raised for this client will appear here." />;
  return (
    <div className="space-y-2">
      <InvoiceTable invoices={data.data} hideClient />
      <p className="text-xs text-muted-foreground">
        <Link to={`/invoices?clientId=${clientId}`} className="hover:underline">
          Open in invoices
        </Link>
      </p>
    </div>
  );
}
