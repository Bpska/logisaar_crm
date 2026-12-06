import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { formatDate, formatINR } from '@/lib/format';
import { AGEING_BUCKETS } from './ageing';
import { useAgeingReport } from './api';

export default function AgeingReportPage() {
  const { data, isLoading, error, refetch } = useAgeingReport();

  return (
    <div>
      <Link to="/invoices" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Invoices
      </Link>
      <PageHeader title="Invoice ageing" description={data ? `Outstanding balances as of ${formatDate(data.asOf)}, by client.` : 'Outstanding balances by client.'} />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading || !data ? (
        <Skeleton className="h-64" />
      ) : data.byClient.length === 0 ? (
        <EmptyState title="Nothing outstanding" description="No unpaid invoices right now." />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                {AGEING_BUCKETS.map((b) => (
                  <TableHead key={b} className="text-right">
                    {b}
                  </TableHead>
                ))}
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.byClient.map((row) => (
                <TableRow key={row.clientId}>
                  <TableCell>
                    <Link to={`/clients/${row.clientId}`} className="hover:underline">
                      {row.clientName}
                    </Link>
                  </TableCell>
                  {AGEING_BUCKETS.map((b) => (
                    <TableCell key={b} className="text-right tabular-nums">
                      {row.totals[b] > 0 ? formatINR(row.totals[b]) : '-'}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-medium tabular-nums">{formatINR(row.total)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell>Total</TableCell>
                {AGEING_BUCKETS.map((b) => (
                  <TableCell key={b} className="text-right tabular-nums">
                    {formatINR(data.bucketTotals[b])}
                  </TableCell>
                ))}
                <TableCell className="text-right tabular-nums">{formatINR(data.grandTotal)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
