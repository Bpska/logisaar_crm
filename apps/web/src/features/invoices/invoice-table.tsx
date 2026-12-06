import { Link } from 'react-router-dom';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StatusBadge } from '@/components/common/status-badge';
import { formatDate, formatINR } from '@/lib/format';
import type { Invoice } from '@/types';

export function InvoiceTable({ invoices, hideClient, basePath = '/invoices' }: { invoices: Invoice[]; hideClient?: boolean; basePath?: string }) {
  return (
    <div className="rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice</TableHead>
            {!hideClient && <TableHead>Client</TableHead>}
            <TableHead>Status</TableHead>
            <TableHead>Issued</TableHead>
            <TableHead>Due</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invoices.map((i) => (
            <TableRow key={i.id}>
              <TableCell>
                <Link to={`${basePath}/${i.id}`} className="font-medium hover:underline">
                  {i.invoiceNumber}
                </Link>
              </TableCell>
              {!hideClient && <TableCell>{i.client?.name ?? '-'}</TableCell>}
              <TableCell>
                <StatusBadge value={i.status} />
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDate(i.issueDate)}</TableCell>
              <TableCell className="text-muted-foreground">{formatDate(i.dueDate)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(i.total)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(i.balanceDue)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
