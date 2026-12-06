import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Briefcase, Combine, Mail, Pencil, Phone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorState } from '@/components/common/empty-state';
import { StatusBadge } from '@/components/common/status-badge';
import { fullName } from '@/lib/format';
import { Can, useCan } from '@/lib/permissions';
import { useClient } from './api';
import { ClientFormSheet } from './client-form-sheet';
import { MergeClientDialog } from './merge-client-dialog';
import { ActivityTab } from './tabs/activity-tab';
import { CommunicationTab } from './tabs/communication-tab';
import { FilesTab } from './tabs/files-tab';
import { GdprTab } from './tabs/gdpr-tab';
import { ClientInvoicesTab } from './tabs/invoices-tab';
import { ClientNotesTab } from './tabs/notes-tab';
import { OnboardingTab } from './tabs/onboarding-tab';
import { OverviewTab } from './tabs/overview-tab';
import { ClientProjectsTab } from './tabs/projects-tab';

const BASE_TABS = ['overview', 'onboarding', 'projects', 'communication', 'files', 'invoices', 'notes', 'activity'] as const;
const TABS = [...BASE_TABS, 'privacy'] as const;

export default function ClientDetailPage() {
  const { id } = useParams();
  const { data: client, isLoading, error, refetch } = useClient(id);
  const [sp, setSp] = useSearchParams();
  const [editOpen, setEditOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const can = useCan();
  const showPrivacy = can('clients:gdpr');
  const tab = TABS.includes(sp.get('tab') as (typeof TABS)[number]) ? (sp.get('tab') as string) : 'overview';

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !client || !id) return <Skeleton className="h-96" />;

  return (
    <div>
      <Link to="/clients" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Clients
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{client.name}</h1>
            <StatusBadge value={client.status} />
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            {client.email && (
              <span className="flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" /> {client.email}
              </span>
            )}
            {client.phone && (
              <span className="flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" /> {client.phone}
              </span>
            )}
            <span>Account manager: {fullName(client.accountManager)}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setSp({ tab: 'projects' }, { replace: true })}
            className="gap-1.5 border-primary/30 hover:border-primary/60"
          >
            <Briefcase className="h-4 w-4 text-primary" /> Works & Deadlines
          </Button>
          <Can permission="clients:merge">
            <Button variant="outline" onClick={() => setMergeOpen(true)}>
              <Combine /> Merge duplicate
            </Button>
          </Can>
          <Can permission="clients:write">
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil /> Edit
            </Button>
          </Can>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(t) => setSp({ tab: t }, { replace: true })}>
        <div className="overflow-x-auto">
          <TabsList>
            {BASE_TABS.map((t) => (
              <TabsTrigger key={t} value={t} className="capitalize">
                {t}
              </TabsTrigger>
            ))}
            {showPrivacy && (
              <TabsTrigger value="privacy" className="capitalize">
                Privacy
              </TabsTrigger>
            )}
          </TabsList>
        </div>
        <TabsContent value="overview">
          <OverviewTab clientId={id} />
        </TabsContent>
        <TabsContent value="onboarding">
          <OnboardingTab clientId={id} />
        </TabsContent>
        <TabsContent value="projects">
          <ClientProjectsTab clientId={id} />
        </TabsContent>
        <TabsContent value="communication">
          <CommunicationTab client={client} />
        </TabsContent>
        <TabsContent value="files">
          <FilesTab clientId={id} />
        </TabsContent>
        <TabsContent value="invoices">
          <ClientInvoicesTab clientId={id} />
        </TabsContent>
        <TabsContent value="notes">
          <ClientNotesTab clientId={id} />
        </TabsContent>
        <TabsContent value="activity">
          <ActivityTab clientId={id} />
        </TabsContent>
        {showPrivacy && (
          <TabsContent value="privacy">
            <GdprTab clientId={id} clientName={client.name} />
          </TabsContent>
        )}
      </Tabs>
      <ClientFormSheet open={editOpen} onOpenChange={setEditOpen} client={client} />
      <MergeClientDialog open={mergeOpen} onOpenChange={setMergeOpen} targetId={id} targetName={client.name} />
    </div>
  );
}
