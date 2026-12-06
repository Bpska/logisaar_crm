import { useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { getErrorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { Mail } from 'lucide-react';
import { useCreateSequence, useEmailSequences, useEnrollInSequence, useSequenceEnrollments, useStopEnrollment } from './api';

function CreateSequenceDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const create = useCreateSequence();

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    create.mutate(
      { name, description: description || undefined },
      {
        onSuccess: () => {
          toast.success('Sequence created');
          setOpen(false);
          setName('');
          setDescription('');
        },
        onError: (e2) => toast.error(getErrorMessage(e2)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="mr-1 h-4 w-4" /> New sequence
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New drip sequence</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={onSubmit}>
          <FormField label="Name" htmlFor="seq-name">
            <Input id="seq-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </FormField>
          <FormField label="Description" htmlFor="seq-desc">
            <Textarea id="seq-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </FormField>
          <DialogFooter>
            <Button type="submit" disabled={create.isPending || !name.trim()}>
              {create.isPending ? 'Creating…' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EnrollDialog({ sequenceId }: { sequenceId: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const enroll = useEnrollInSequence(sequenceId);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    enroll.mutate(
      { email },
      {
        onSuccess: () => {
          toast.success('Enrolled');
          setOpen(false);
          setEmail('');
        },
        onError: (e2) => toast.error(getErrorMessage(e2)),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Enroll
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enroll by email</DialogTitle>
        </DialogHeader>
        <form className="space-y-4" onSubmit={onSubmit}>
          <FormField label="Email address" htmlFor="enroll-email">
            <Input id="enroll-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </FormField>
          <DialogFooter>
            <Button type="submit" disabled={enroll.isPending || !email.trim()}>
              {enroll.isPending ? 'Enrolling…' : 'Enroll'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SequenceEnrollments({ sequenceId }: { sequenceId: string }) {
  const { data, isLoading } = useSequenceEnrollments(sequenceId);
  const stop = useStopEnrollment(sequenceId);
  if (isLoading) return <Skeleton className="h-24" />;
  if (!data?.length) return <p className="p-3 text-sm text-muted-foreground">No enrollments yet.</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Email</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Step</TableHead>
          <TableHead>Next send</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {data.map((en) => (
          <TableRow key={en.id}>
            <TableCell>{en.email}</TableCell>
            <TableCell>
              <StatusBadge value={en.status} />
            </TableCell>
            <TableCell>{en.currentStep}</TableCell>
            <TableCell className="text-muted-foreground">{en.nextSendAt ? formatDate(en.nextSendAt) : '—'}</TableCell>
            <TableCell>
              {en.status === 'active' && (
                <Button size="sm" variant="ghost" onClick={() => stop.mutate(en.id)} disabled={stop.isPending}>
                  Stop
                </Button>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function EmailSequencesPage() {
  const can = useCan();
  const { data, isLoading, error, refetch } = useEmailSequences();
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div>
      <PageHeader title="Email Sequences" description="Drip sequences of templated emails; enrollments advance step by step." actions={can('comms:write') ? <CreateSequenceDialog /> : undefined} />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-64" />
      ) : !data?.data.length ? (
        <EmptyState icon={Mail} title="No sequences yet" description="Create a sequence, add steps from Settings -> Email Templates, then enroll a contact." />
      ) : (
        <div className="space-y-3">
          {data.data.map((seq) => (
            <Card key={seq.id} className="overflow-hidden">
              <button type="button" className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-muted/50" onClick={() => setExpanded(expanded === seq.id ? null : seq.id)}>
                <div>
                  <p className="font-medium">{seq.name}</p>
                  <p className="text-sm text-muted-foreground">{seq.steps.length} step{seq.steps.length === 1 ? '' : 's'}{seq.description ? ` · ${seq.description}` : ''}</p>
                </div>
                <StatusBadge value={seq.status} />
              </button>
              {expanded === seq.id && (
                <div className="border-t">
                  <div className="flex items-center justify-between px-4 py-2">
                    <p className="text-sm font-medium text-muted-foreground">Enrollments</p>
                    <EnrollDialog sequenceId={seq.id} />
                  </div>
                  <SequenceEnrollments sequenceId={seq.id} />
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
