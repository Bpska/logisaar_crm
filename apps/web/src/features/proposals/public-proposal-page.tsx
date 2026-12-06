import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Download, MessageSquareWarning } from 'lucide-react';
import type { ProposalAcceptResult } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { getErrorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatINR, humanize } from '@/lib/format';
import { AcceptForm } from './accept-form';
import { publicProposalPdfUrl, useAcceptProposal, usePublicProposal, useRejectProposal } from './api';
import { ProposalTotals } from './proposal-totals';

/** Standalone, unauthenticated page at /p/:token: no app shell, no login. */
export default function PublicProposalPage() {
  const { token = '' } = useParams<{ token: string }>();
  const { data: p, isLoading, error } = usePublicProposal(token);
  const accept = useAcceptProposal(token);
  const reject = useRejectProposal(token);
  const [result, setResult] = useState<ProposalAcceptResult | null>(null);
  const [mode, setMode] = useState<'accept' | 'changes'>('accept');
  const [reason, setReason] = useState('');

  return (
    <div className="min-h-screen bg-muted/30">
      <div className="mx-auto max-w-4xl px-4 py-10">
        {isLoading && <Skeleton className="h-96" />}
        {error && (
          <Card>
            <CardHeader>
              <CardTitle>This link isn't valid</CardTitle>
              <CardDescription>The proposal may have been withdrawn. Please contact us for a new link.</CardDescription>
            </CardHeader>
          </Card>
        )}
        {p && (
          <div className="space-y-6">
            <Card>
              <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  {p.supplier.logoUrl && <img src={p.supplier.logoUrl} alt="" className="mb-2 h-10" />}
                  <p className="text-lg font-semibold">{p.supplier.legalName ?? p.supplier.name}</p>
                  {p.supplier.address && <p className="text-sm text-muted-foreground">{p.supplier.address}</p>}
                  {p.supplier.gstin && <p className="text-xs text-muted-foreground">GSTIN {p.supplier.gstin}</p>}
                </div>
                <div className="space-y-1 text-sm sm:text-right">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">Proposal</p>
                  <p className="font-semibold">{p.number}</p>
                  <p className="text-muted-foreground">Valid until {formatDate(p.validUntil)}</p>
                  <a className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline" href={publicProposalPdfUrl(token)}>
                    <Download className="h-3.5 w-3.5" /> Download PDF
                  </a>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <h1 className="text-2xl font-semibold tracking-tight">{p.title}</h1>
                  {p.customer.name && (
                    <p className="text-sm text-muted-foreground">
                      Prepared for {p.customer.name}
                      {p.customer.gstin ? ` (GSTIN ${p.customer.gstin})` : ''}
                    </p>
                  )}
                </div>
                {p.introduction && <p className="whitespace-pre-line text-sm leading-relaxed">{p.introduction}</p>}
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>HSN/SAC</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Rate</TableHead>
                        <TableHead className="text-right">GST</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {p.items.map((it, i) => (
                        <TableRow key={i}>
                          <TableCell className="whitespace-pre-line">
                            {it.description}
                            {it.billingType === 'retainer' && <span className="ml-2 text-xs text-muted-foreground">(retainer)</span>}
                            {Number(it.discount) > 0 && <span className="block text-xs text-muted-foreground">Discount {formatINR(it.discount)}</span>}
                          </TableCell>
                          <TableCell>{it.hsnSac ?? '-'}</TableCell>
                          <TableCell className="text-right">
                            {Number(it.quantity)} {it.unit ?? ''}
                          </TableCell>
                          <TableCell className="text-right">{formatINR(it.unitPrice)}</TableCell>
                          <TableCell className="text-right">{Number(it.taxRate)}%</TableCell>
                          <TableCell className="text-right">{formatINR(it.amount)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <ProposalTotals totals={p} isInterState={p.isInterState} placeOfSupply={p.placeOfSupply} />
                {p.terms && (
                  <div>
                    <h2 className="mb-1 text-sm font-semibold">Terms &amp; conditions</h2>
                    <p className="whitespace-pre-line text-sm text-muted-foreground">{p.terms}</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {result || p.status === 'accepted' ? (
              <Card className="border-emerald-300">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-emerald-700">
                    <CheckCircle2 className="h-5 w-5" /> Proposal accepted
                  </CardTitle>
                  <CardDescription>
                    Signed by {p.acceptedByName ?? result?.proposal.acceptedByName} on {formatDateTime(p.acceptedAt ?? result?.proposal.acceptedAt)}. Thank you!
                  </CardDescription>
                </CardHeader>
                {result && (result.projectId || result.invoiceId) && (
                  <CardContent className="space-y-1 text-sm">
                    {result.projectId && <p>Your project has been set up and our team will be in touch shortly.</p>}
                    {result.invoiceId && <p>Your first invoice has been prepared and will be shared with you.</p>}
                    <p>
                      <a className="text-primary underline-offset-4 hover:underline" href={result.invoiceId ? `/portal/invoices/${result.invoiceId}` : '/portal'}>
                        Sign in to the client portal
                      </a>{' '}
                      to follow progress{result.invoiceId ? ' and view the invoice' : ''}.
                    </p>
                  </CardContent>
                )}
              </Card>
            ) : p.status === 'rejected' ? (
              <Card>
                <CardHeader>
                  <CardTitle>Changes requested</CardTitle>
                  <CardDescription>Thanks for the feedback. We'll send you a revised proposal.</CardDescription>
                </CardHeader>
              </Card>
            ) : !p.canRespond ? (
              <Card>
                <CardHeader>
                  <CardTitle>{p.isExpired ? 'This proposal has expired' : `This proposal is ${humanize(p.status).toLowerCase()}`}</CardTitle>
                  <CardDescription>Please contact us for an updated proposal.</CardDescription>
                </CardHeader>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <div className="flex gap-2">
                    <Button variant={mode === 'accept' ? 'default' : 'outline'} size="sm" onClick={() => setMode('accept')}>
                      Accept
                    </Button>
                    <Button variant={mode === 'changes' ? 'default' : 'outline'} size="sm" onClick={() => setMode('changes')}>
                      <MessageSquareWarning className="mr-1 h-4 w-4" /> Request changes
                    </Button>
                  </div>
                </CardHeader>
                <CardContent>
                  {mode === 'accept' ? (
                    <>
                      <AcceptForm total={formatINR(p.total)} submitting={accept.isPending} onSubmit={(v) => accept.mutateAsync(v).then(setResult).catch(() => undefined)} />
                      {accept.error && (
                        <p role="alert" className="mt-2 text-sm text-destructive">
                          {getErrorMessage(accept.error)}
                        </p>
                      )}
                    </>
                  ) : (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        reject.mutate({ reason: reason.trim() || undefined });
                      }}
                    >
                      <Textarea aria-label="What should we change?" placeholder="What should we change?" value={reason} onChange={(e) => setReason(e.target.value)} rows={4} />
                      <Button type="submit" variant="outline" disabled={reject.isPending}>
                        Send feedback
                      </Button>
                      {reject.error && (
                        <p role="alert" className="text-sm text-destructive">
                          {getErrorMessage(reject.error)}
                        </p>
                      )}
                    </form>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
