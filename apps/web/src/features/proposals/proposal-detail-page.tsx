import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, Copy, Download, Eye, Pencil, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorState } from '@/components/common/empty-state';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { getErrorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatINR, fullName } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { downloadProposalPdf, useProposal, useProposalViews, useSendProposal } from './api';
import { ProposalTotals } from './proposal-totals';

export default function ProposalDetailPage() {
  const { id = '' } = useParams<{ id: string }>();
  const { data: p, isLoading, error, refetch } = useProposal(id);
  const views = useProposalViews(id, !!p?.shareToken);
  const send = useSendProposal(id);
  const can = useCan();
  const [shareOpen, setShareOpen] = useState(false);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !p) return <Skeleton className="h-96" />;

  const editable = ['draft', 'sent', 'viewed'].includes(p.status);
  const canSend = ['draft', 'expired', 'sent', 'viewed'].includes(p.status) && p.items.length > 0;
  const copy = async () => {
    if (!p.publicUrl) return;
    try {
      await navigator.clipboard.writeText(p.publicUrl);
      toast.success('Link copied');
    } catch {
      toast.error('Copy failed; select the link and copy it manually');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {p.number} <StatusBadge value={p.status} />
          </span>
        }
        description={p.title}
        actions={
          <>
            <Button variant="outline" onClick={() => downloadProposalPdf(p.id, `${p.number}.pdf`).catch((e) => toast.error(getErrorMessage(e)))}>
              <Download className="mr-1 h-4 w-4" /> PDF
            </Button>
            {can('proposals:write') && editable && (
              <Button variant="outline" asChild>
                <Link to={`/proposals/${p.id}/edit`}>
                  <Pencil className="mr-1 h-4 w-4" /> Edit
                </Link>
              </Button>
            )}
            {can('proposals:write') && canSend && (
              <Button
                disabled={send.isPending}
                onClick={() =>
                  send.mutate(undefined, {
                    onSuccess: () => setShareOpen(true),
                    onError: (e) => toast.error(getErrorMessage(e)),
                  })
                }
              >
                <Send className="mr-1 h-4 w-4" /> {p.status === 'sent' || p.status === 'viewed' ? 'Share link' : 'Send'}
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Line items</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Description</TableHead>
                  <TableHead>HSN/SAC</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">GST</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {p.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="whitespace-pre-line">
                      {i.description}
                      {Number(i.discount) > 0 && <span className="block text-xs text-muted-foreground">Discount {formatINR(i.discount)}</span>}
                    </TableCell>
                    <TableCell>{i.hsnSac ?? '-'}</TableCell>
                    <TableCell className="text-right">
                      {Number(i.quantity)} {i.unit ?? ''}
                    </TableCell>
                    <TableCell className="text-right">{formatINR(i.unitPrice)}</TableCell>
                    <TableCell className="text-right">{Number(i.taxRate)}%</TableCell>
                    <TableCell className="text-right">{formatINR(i.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ProposalTotals totals={p} isInterState={p.isInterState} placeOfSupply={p.placeOfSupply} />
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <p>
                <span className="text-muted-foreground">Client:</span> {p.client?.name ?? p.lead?.name ?? '-'}
              </p>
              {p.deal && (
                <p>
                  <span className="text-muted-foreground">Deal:</span> <Link className="underline-offset-4 hover:underline" to="/deals">{p.deal.title}</Link>
                </p>
              )}
              <p>
                <span className="text-muted-foreground">Valid until:</span> {formatDate(p.validUntil)}
              </p>
              <p>
                <span className="text-muted-foreground">Sent:</span> {formatDateTime(p.sentAt)}
              </p>
              <p>
                <span className="text-muted-foreground">Created by:</span> {fullName(p.createdBy)}
              </p>
              {p.notes && <p className="whitespace-pre-line rounded-md bg-muted p-2 text-xs">{p.notes}</p>}
            </CardContent>
          </Card>

          {p.status === 'accepted' && (
            <Card className="border-emerald-300">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Accepted
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5 text-sm">
                <p>
                  Signed by <strong>{p.acceptedByName}</strong> ({p.acceptedByEmail})
                </p>
                <p className="text-muted-foreground">
                  {formatDateTime(p.acceptedAt)} · IP {p.acceptedIp ?? '-'}
                </p>
                {p.acceptedProjectId && (
                  <p>
                    <Link className="text-primary underline-offset-4 hover:underline" to={`/projects/${p.acceptedProjectId}`}>
                      Open project
                    </Link>
                  </p>
                )}
                {p.acceptedInvoiceId && (
                  <p>
                    <Link className="text-primary underline-offset-4 hover:underline" to={`/invoices/${p.acceptedInvoiceId}`}>
                      Open first invoice
                    </Link>
                  </p>
                )}
              </CardContent>
            </Card>
          )}
          {p.status === 'rejected' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Changes requested</CardTitle>
              </CardHeader>
              <CardContent className="text-sm">{p.rejectionReason ?? 'No reason given.'}</CardContent>
            </Card>
          )}

          {p.shareToken && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Eye className="h-4 w-4" /> {p.shareViewCount} view{p.shareViewCount === 1 ? '' : 's'}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {p.publicUrl && (
                  <Button variant="outline" size="sm" onClick={copy}>
                    <Copy className="mr-1 h-3.5 w-3.5" /> Copy share link
                  </Button>
                )}
                {views.data?.slice(0, 10).map((v) => (
                  <p key={v.id} className="text-muted-foreground">
                    {formatDateTime(v.viewedAt)} · {v.ip ?? 'unknown IP'}
                  </p>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Proposal sent</DialogTitle>
            <DialogDescription>Share this link with the client. They can view, download the PDF and accept it without logging in.</DialogDescription>
          </DialogHeader>
          <Input readOnly value={p.publicUrl ?? ''} aria-label="Share link" onFocus={(e) => e.currentTarget.select()} />
          <DialogFooter>
            <Button variant="outline" onClick={copy}>
              <Copy className="mr-1 h-4 w-4" /> Copy link
            </Button>
            {p.publicUrl && (
              <Button asChild>
                <a href={p.publicUrl} target="_blank" rel="noreferrer">
                  Open
                </a>
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
