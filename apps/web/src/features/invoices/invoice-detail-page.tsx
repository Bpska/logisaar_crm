import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, IndianRupee, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';
import { formatDate, formatINR, humanize, toNumber } from '@/lib/format';
import { Can } from '@/lib/permissions';
import type { Invoice } from '@/types';
import { useCreditNotes, useInvoice, usePayments } from './api';
import { CreditNoteDialog } from './credit-note-dialog';
import { PaymentLinkCard } from './payment-link-card';
import { RecordPaymentDialog } from './record-payment-dialog';

export function GstBreakdown({ invoice }: { invoice: Invoice }) {
  const interState = invoice.isInterState ?? toNumber(invoice.igstTotal) > 0;
  const rows: [string, string | number][] = [['Subtotal (taxable value)', invoice.subtotal]];
  if (interState) rows.push(['IGST', invoice.igstTotal]);
  else rows.push(['CGST', invoice.cgstTotal], ['SGST', invoice.sgstTotal]);
  return (
    <dl className="ml-auto w-full max-w-xs space-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="tabular-nums">{formatINR(value)}</dd>
        </div>
      ))}
      <div className="flex justify-between border-t pt-2 font-semibold">
        <dt>Total</dt>
        <dd className="tabular-nums">{formatINR(invoice.total)}</dd>
      </div>
      <div className="flex justify-between">
        <dt className="text-muted-foreground">Paid</dt>
        <dd className="tabular-nums">{formatINR(invoice.amountPaid)}</dd>
      </div>
      <div className="flex justify-between font-semibold">
        <dt>Balance due</dt>
        <dd className="tabular-nums">{formatINR(invoice.balanceDue)}</dd>
      </div>
    </dl>
  );
}

export default function InvoiceDetailPage() {
  const { id } = useParams();
  const { data: invoice, isLoading, error, refetch } = useInvoice(id);
  const payments = usePayments(id);
  const creditNotes = useCreditNotes(id);
  const [payOpen, setPayOpen] = useState(false);
  const [creditNoteOpen, setCreditNoteOpen] = useState(false);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !invoice) return <Skeleton className="h-96" />;
  const interState = invoice.isInterState ?? toNumber(invoice.igstTotal) > 0;
  const canPay = toNumber(invoice.balanceDue) > 0 && invoice.status !== 'void' && invoice.status !== 'draft';
  const canAdjust = toNumber(invoice.balanceDue) > 0 && invoice.status !== 'void' && invoice.status !== 'draft';
  const paymentList = payments.data?.data ?? invoice.payments ?? [];
  const creditNoteList = creditNotes.data?.data ?? [];

  return (
    <div>
      <Link to="/invoices" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Invoices
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{invoice.invoiceNumber}</h1>
            <StatusBadge value={invoice.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {invoice.client ? (
              <Link to={`/clients/${invoice.client.id}`} className="hover:underline">
                {invoice.client.name}
              </Link>
            ) : (
              'Client'
            )}{' '}
            - issued {formatDate(invoice.issueDate)}, due {formatDate(invoice.dueDate)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Can permission="invoices:write">
            {canAdjust && (
              <Button variant="outline" onClick={() => setCreditNoteOpen(true)}>
                <ReceiptText /> Credit note
              </Button>
            )}
          </Can>
          <Can permission="payments:write">
            {canPay && (
              <Button onClick={() => setPayOpen(true)}>
                <IndianRupee /> Record payment
              </Button>
            )}
          </Can>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Line items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead>HSN/SAC</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Taxable</TableHead>
                  <TableHead className="text-right">GST %</TableHead>
                  <TableHead className="text-right">{interState ? 'IGST' : 'CGST + SGST'}</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(invoice.items ?? []).map((it) => (
                  <TableRow key={it.id}>
                    <TableCell>{it.description}</TableCell>
                    <TableCell>{it.hsnSac ?? '-'}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(it.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(it.unitPrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(it.taxableAmount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{toNumber(it.taxRate)}%</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {interState ? formatINR(it.igstAmount) : `${formatINR(it.cgstAmount)} + ${formatINR(it.sgstAmount)}`}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(it.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <GstBreakdown invoice={invoice} />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Tax details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Billing GSTIN: </span>
                {invoice.billingGstin ?? invoice.client?.gstin ?? '-'}
              </p>
              <p>
                <span className="text-muted-foreground">Place of supply: </span>
                {invoice.placeOfSupply ?? '-'}
              </p>
              <p>
                <span className="text-muted-foreground">Supply type: </span>
                {interState ? 'Inter-state (IGST)' : 'Intra-state (CGST + SGST)'}
              </p>
            </CardContent>
          </Card>
          {canPay && (
            <Card>
              <CardHeader>
                <CardTitle>Collect online</CardTitle>
              </CardHeader>
              <CardContent>
                <PaymentLinkCard invoice={invoice} />
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {paymentList.length === 0 ? (
                <p className="text-sm text-muted-foreground">No payments recorded.</p>
              ) : (
                <ul className="divide-y">
                  {paymentList.map((p) => (
                    <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                      <div>
                        <p className="font-medium tabular-nums">{formatINR(p.amount)}</p>
                        <p className="text-xs text-muted-foreground">
                          {humanize(p.method)} - {formatDate(p.paidAt)}
                          {p.reference ? ` - ${p.reference}` : ''}
                        </p>
                      </div>
                      {toNumber(p.tdsAmount) > 0 && <span className="text-xs text-muted-foreground">TDS {formatINR(p.tdsAmount)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          {creditNoteList.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Credit notes</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {creditNoteList.map((cn) => (
                    <li key={cn.id} className="py-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{cn.number}</span>
                        <span className="tabular-nums">{formatINR(cn.amount)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {cn.reason} - {formatDate(cn.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
      <RecordPaymentDialog invoice={invoice} open={payOpen} onOpenChange={setPayOpen} />
      <CreditNoteDialog invoice={invoice} open={creditNoteOpen} onOpenChange={setCreditNoteOpen} />
    </div>
  );
}
