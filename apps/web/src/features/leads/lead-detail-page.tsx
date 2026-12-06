import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Building2, CalendarClock, CheckCircle2, Clock, IndianRupee, Mail, Pencil, Phone, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { LEAD_STATUSES, type LeadStatus } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ErrorState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UserSelect } from '@/components/common/user-select';
import { getErrorMessage } from '@/lib/api';
import { formatDate, formatDateTime, fullName, humanize, timeAgo } from '@/lib/format';
import { Can } from '@/lib/permissions';
import type { Client } from '@/types';
import { useAddLeadActivity, useAssignLead, useConvertLead, useLead, useLeadActivities, useUpdateLeadStatus } from './api';
import { LeadFormSheet } from './lead-form-sheet';

const ACTIVITY_TYPES = ['note', 'call', 'email', 'meeting', 'whatsapp'];

export default function LeadDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: lead, isLoading, error, refetch } = useLead(id);
  const activities = useLeadActivities(id);
  const updateStatus = useUpdateLeadStatus();
  const assign = useAssignLead();
  const addActivity = useAddLeadActivity(id ?? '');
  const convert = useConvertLead(id ?? '');
  const [editOpen, setEditOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [accountManager, setAccountManager] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('');
  const [projectDays, setProjectDays] = useState(30);
  const [dealValue, setDealValue] = useState('');
  const [actType, setActType] = useState('note');
  const [actText, setActText] = useState('');

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !lead) return <Skeleton className="h-96" />;

  const handleOpenConvert = () => {
    const rawServices = lead.serviceInterest ?? [];
    const servicesStr = rawServices.map((s) => s.replace(/_/g, ' ')).join(', ');
    const initialName = `${lead.companyName || lead.name} - ${servicesStr || 'Client Delivery'}`;
    setProjectName(initialName);
    setDealValue(lead.estimatedValue ?? '');
    setAccountManager(lead.ownerId ?? null);
    setConvertOpen(true);
  };

  const onConvert = () =>
    convert.mutate(
      {
        accountManagerId: accountManager,
        projectName: projectName.trim() || undefined,
        projectDays,
        dealValueInr: dealValue.trim() || undefined,
      },
      {
        onSuccess: (res) => {
          const client = ('client' in res ? res.client : res) as Client;
          toast.success('🎉 Lead successfully confirmed & converted to Client!');
          setConvertOpen(false);
          navigate(`/clients/${client.id}`);
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );

  return (
    <div>
      <Link to="/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Leads
      </Link>

      {/* Prominent Banner when converted */}
      {lead.convertedClientId && (
        <div className="mb-6 flex flex-col gap-3 rounded-xl border border-primary/40 bg-primary/10 p-4 text-foreground sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="font-semibold text-foreground">Lead Converted to Active Client!</p>
              <p className="text-xs text-muted-foreground">
                This lead is confirmed. Client profile, scheduled works, deadlines, and invoices are live in the Client section.
              </p>
            </div>
          </div>
          <Button asChild className="gap-1.5 shadow-sm">
            <Link to={`/clients/${lead.convertedClientId}`}>
              <Building2 className="h-4 w-4" /> View Client & Works <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{lead.name}</h1>
            <StatusBadge value={lead.status} />
          </div>
          {lead.companyName && <p className="mt-1 text-muted-foreground">{lead.companyName}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Can permission="leads:write">
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil className="mr-1.5 h-4 w-4" /> Edit
            </Button>
            {lead.convertedClientId ? (
              <Button asChild className="gap-1.5">
                <Link to={`/clients/${lead.convertedClientId}`}>
                  <Building2 className="h-4 w-4" /> View Client Section
                </Link>
              </Button>
            ) : (
              <Button onClick={handleOpenConvert} className="gap-1.5 font-semibold">
                <Sparkles className="h-4 w-4" /> Convert to Client
              </Button>
            )}
          </Can>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {lead.email && (
                <p className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-muted-foreground" /> {lead.email}
                </p>
              )}
              {lead.phone && (
                <p className="flex items-center gap-2">
                  <Phone className="h-4 w-4 text-muted-foreground" /> {lead.phone}
                </p>
              )}
              {lead.companyName && (
                <p className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" /> {lead.companyName}
                </p>
              )}
              <p className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-muted-foreground" /> Created {formatDate(lead.createdAt)}
              </p>
              <dl className="grid grid-cols-2 gap-3 border-t pt-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Source</dt>
                  <dd>{humanize(lead.source)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Score</dt>
                  <dd>{lead.score}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Interested in</dt>
                  <dd>{lead.serviceInterest?.length ? lead.serviceInterest.map(humanize).join(', ') : '-'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-muted-foreground">Next follow-up</dt>
                  <dd>{formatDateTime(lead.nextFollowUpAt)}</dd>
                </div>
              </dl>
              {lead.notes && <p className="whitespace-pre-wrap border-t pt-3 text-muted-foreground">{lead.notes}</p>}
            </CardContent>
          </Card>

          <Can permission="leads:write">
            <Card>
              <CardHeader>
                <CardTitle>Manage</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">Status</p>
                  <Select
                    value={lead.status}
                    onValueChange={(status) =>
                      updateStatus.mutate({ id: lead.id, status: status as LeadStatus }, { onError: (e) => toast.error(getErrorMessage(e)) })
                    }
                  >
                    <SelectTrigger aria-label="Change status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEAD_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {humanize(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <p className="text-sm font-medium">Owner</p>
                  <UserSelect
                    value={lead.ownerId}
                    onChange={(ownerId) =>
                      assign.mutate({ id: lead.id, ownerId }, { onSuccess: () => toast.success('Owner updated'), onError: (e) => toast.error(getErrorMessage(e)) })
                    }
                  />
                  <p className="text-xs text-muted-foreground">Currently: {fullName(lead.owner)}</p>
                </div>
              </CardContent>
            </Card>
          </Can>
        </div>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Activity</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <Can permission="leads:write">
              <form
                className="space-y-2 rounded-lg border p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!actText.trim()) return;
                  addActivity.mutate(
                    { type: actType, description: actText.trim() },
                    {
                      onSuccess: () => setActText(''),
                      onError: (err) => toast.error(getErrorMessage(err)),
                    },
                  );
                }}
              >
                <div className="flex gap-2">
                  <Select value={actType} onValueChange={setActType}>
                    <SelectTrigger className="w-32" aria-label="Activity type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACTIVITY_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {humanize(t)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Textarea placeholder="Log a call, meeting or note..." value={actText} onChange={(e) => setActText(e.target.value)} rows={3} aria-label="Activity text" />
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={addActivity.isPending || !actText.trim()}>
                    Add activity
                  </Button>
                </div>
              </form>
            </Can>

            {activities.isLoading ? (
              <Skeleton className="h-32" />
            ) : activities.data?.data.length ? (
              <ol className="relative space-y-5 border-l pl-6">
                {activities.data.data.map((a) => (
                  <li key={a.id} className="relative">
                    <span className="absolute -left-[31px] top-1 h-3 w-3 rounded-full border-2 border-background bg-primary" />
                    <div className="flex flex-wrap items-baseline gap-2 text-sm">
                      <span className="font-medium">{humanize(a.type)}</span>
                      <span className="text-xs text-muted-foreground">
                        {a.user ? `${fullName(a.user)} - ` : ''}
                        {timeAgo(a.occurredAt)}
                      </span>
                    </div>
                    {(a.title || a.description) && <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted-foreground">{a.description ?? a.title}</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No activity logged yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <LeadFormSheet open={editOpen} onOpenChange={setEditOpen} lead={lead} />

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" /> Convert Lead to Active Client
            </DialogTitle>
            <DialogDescription>
              {lead.name} will be confirmed as won and added into the Client section. Initial delivery work will be scheduled with deadlines and budget.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3 text-sm">
            <div className="space-y-1.5">
              <Label htmlFor="conv-work-name">Client Work / Project Name</Label>
              <Input
                id="conv-work-name"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. Website Development & Cloud Setup"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="conv-deal-value">Price / Budget (INR ₹)</Label>
                <div className="relative">
                  <IndianRupee className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="conv-deal-value"
                    type="number"
                    className="pl-8"
                    value={dealValue}
                    onChange={(e) => setDealValue(e.target.value)}
                    placeholder="e.g. 50000"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="conv-days">Days to Complete</Label>
                <div className="relative">
                  <Clock className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="conv-days"
                    type="number"
                    min="1"
                    max="365"
                    className="pl-8"
                    value={projectDays}
                    onChange={(e) => setProjectDays(parseInt(e.target.value) || 30)}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Account Manager</Label>
              <UserSelect value={accountManager} onChange={setAccountManager} placeholder="Choose account manager..." />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConvertOpen(false)}>
              Cancel
            </Button>
            <Button onClick={onConvert} disabled={convert.isPending} className="font-semibold gap-1.5">
              {convert.isPending ? 'Converting...' : 'Confirm & Convert to Client'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
