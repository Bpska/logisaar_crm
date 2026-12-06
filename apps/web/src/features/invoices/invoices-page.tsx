import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { INVOICE_STATUSES } from '@logisaar/shared-types';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FilterSelect } from '@/components/common/filter-select';
import { PageHeader } from '@/components/common/page-header';
import { Pagination } from '@/components/common/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { useTableState } from '@/lib/hooks';
import { useInvoices } from './api';
import { InvoiceTable } from './invoice-table';

export default function InvoicesPage() {
  const table = useTableState(['status', 'clientId'], { sort: '-issueDate' });
  const { data, isLoading, error, refetch } = useInvoices(table.params);

  return (
    <div>
      <PageHeader
        title="Invoices"
        description="GST invoices, balances and payments."
        actions={
          <Button variant="outline" asChild>
            <Link to="/invoices/ageing">
              <BarChart3 /> Ageing report
            </Link>
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <FilterSelect label="Status" value={table.filters.status} options={INVOICE_STATUSES} onChange={(v) => table.setFilter('status', v)} />
        {table.filters.clientId && (
          <button type="button" className="rounded-full border px-3 text-sm hover:bg-muted" onClick={() => table.setFilter('clientId', null)}>
            Client filter active - clear
          </button>
        )}
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-64" />
      ) : !data?.data.length ? (
        <EmptyState title="No invoices found" />
      ) : (
        <Card>
          <InvoiceTable invoices={data.data} />
          <Pagination meta={data.meta} onPage={table.setPage} />
        </Card>
      )}
    </div>
  );
}
