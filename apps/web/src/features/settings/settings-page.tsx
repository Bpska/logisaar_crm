import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { StatusBadge } from '@/components/common/status-badge';
import { UserAvatar } from '@/components/common/user-avatar';
import { useUsers } from '@/features/users/api';
import { getErrorMessage } from '@/lib/api';
import { formatDate, fullName, humanize } from '@/lib/format';
import { hexToHslTriple } from '@/lib/utils';
import { useCan } from '@/lib/permissions';
import { RolesPermissionsPanel } from '@/features/roles/permission-matrix';
import { useEmailStatus } from '@/features/comms/api';
import { Link } from 'react-router-dom';
import { CustomFieldsAdmin } from '@/features/custom-fields/custom-fields-admin';
import { PipelineEditor } from '@/features/pipelines/pipeline-editor';
import { useOrganization, useUpdateOrganization } from './api';
import { ApiKeysPanel } from './api-keys-panel';
import { AuditLogPanel } from './audit-log-panel';
import { DataExportPanel } from './data-export-panel';
import { SecurityPanel } from './security-panel';
import { WebhooksLogPanel } from './webhooks-log-panel';
import { WhatsappPanel } from './whatsapp-panel';

function EmailPanel() {
  const { data, isLoading, error, refetch } = useEmailStatus();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-40 max-w-xl" />;
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Outbound email</CardTitle>
        <CardDescription>Provider used for sends, tracking pixels, click links and the unsubscribe footer.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between rounded-md border p-3">
          <div>
            <p className="text-sm font-medium">{humanize(data?.provider ?? 'smtp')}</p>
            <p className="text-xs text-muted-foreground">Sending as {data?.fromAddress}</p>
          </div>
          <StatusBadge value={data?.configured ? 'active' : 'paused'} />
        </div>
        {!data?.configured && (
          <p className="text-xs text-muted-foreground">
            No {data?.provider === 'resend' ? 'RESEND_API_KEY' : 'SMTP_HOST'} is set in the environment — sends will fail until it is configured.
          </p>
        )}
        <Link to="/email-sequences" className="text-sm text-primary underline-offset-2 hover:underline">
          Manage drip sequences &amp; templates &rarr;
        </Link>
      </CardContent>
    </Card>
  );
}

function UsersPanel() {
  const { data, isLoading, error, refetch } = useUsers();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading) return <Skeleton className="h-48" />;
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>User</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Last login</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data?.data.map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  <UserAvatar user={u} />
                  <div>
                    <p className="font-medium">{fullName(u)}</p>
                    <p className="text-xs text-muted-foreground">{u.email}</p>
                  </div>
                </div>
              </TableCell>
              <TableCell>{humanize(u.role)}</TableCell>
              <TableCell>
                <StatusBadge value={u.isActive === false ? 'paused' : 'active'} />
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDate(u.lastLoginAt)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

function OrgPanel() {
  const can = useCan();
  const canEdit = can('settings:write');
  const { data: org, isLoading, error, refetch } = useOrganization();
  const update = useUpdateOrganization();

  const [name, setName] = useState('');
  const [website, setWebsite] = useState('');
  const [gstin, setGstin] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [primaryColor, setPrimaryColor] = useState('#4F46E5');
  const [invoiceFooterText, setInvoiceFooterText] = useState('');
  const [portalWelcomeMessage, setPortalWelcomeMessage] = useState('');

  useEffect(() => {
    if (!org) return;
    setName(org.name ?? '');
    setWebsite(org.website ?? '');
    setGstin(org.gstin ?? '');
    setLogoUrl(org.logoUrl ?? '');
    setPrimaryColor(org.primaryColor ?? '#4F46E5');
    setInvoiceFooterText(org.invoiceFooterText ?? '');
    setPortalWelcomeMessage(org.portalWelcomeMessage ?? '');
  }, [org]);

  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !org) return <Skeleton className="h-96 max-w-3xl" />;

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    update.mutate(
      {
        name,
        website: website || null,
        gstin: gstin || null,
        logoUrl: logoUrl || null,
        primaryColor,
        invoiceFooterText: invoiceFooterText || null,
        portalWelcomeMessage: portalWelcomeMessage || null,
      },
      { onSuccess: () => toast.success('Organization settings saved'), onError: (e2) => toast.error(getErrorMessage(e2)) },
    );
  };

  return (
    <div className="grid max-w-5xl gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader>
          <CardTitle>Organization profile</CardTitle>
          <CardDescription>Shown on invoices and client emails.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={onSubmit}>
            <FormField label="Company name" htmlFor="org-name">
              <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} />
            </FormField>
            <FormField label="Website" htmlFor="org-web">
              <Input id="org-web" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://logisaar.in" disabled={!canEdit} />
            </FormField>
            <FormField label="GSTIN" htmlFor="org-gstin">
              <Input id="org-gstin" value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="21AAAAA0000A1Z5" disabled={!canEdit} />
            </FormField>

            <hr className="my-2" />
            <p className="text-sm font-medium">Branding</p>
            <FormField label="Logo URL" htmlFor="org-logo" hint="Upload a logo via Files, then paste its URL here.">
              <Input id="org-logo" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." disabled={!canEdit} />
            </FormField>
            <FormField label="Primary color" htmlFor="org-color" hint="Used to theme the client portal and invoice PDFs.">
              <div className="flex items-center gap-2">
                <input
                  id="org-color"
                  type="color"
                  value={/^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : '#4F46E5'}
                  onChange={(e) => setPrimaryColor(e.target.value)}
                  disabled={!canEdit}
                  className="h-9 w-12 shrink-0 cursor-pointer rounded border bg-transparent p-1 disabled:cursor-not-allowed"
                  aria-label="Primary color"
                />
                <Input value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} disabled={!canEdit} className="font-mono" maxLength={7} />
              </div>
            </FormField>
            <FormField label="Invoice footer text" htmlFor="org-invoice-footer">
              <Textarea id="org-invoice-footer" value={invoiceFooterText} onChange={(e) => setInvoiceFooterText(e.target.value)} rows={2} disabled={!canEdit} />
            </FormField>
            <FormField label="Portal welcome message" htmlFor="org-portal-welcome" hint="Shown to clients on the portal home.">
              <Textarea id="org-portal-welcome" value={portalWelcomeMessage} onChange={(e) => setPortalWelcomeMessage(e.target.value)} rows={2} disabled={!canEdit} />
            </FormField>

            <Button type="submit" disabled={!canEdit || update.isPending}>
              {update.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle className="text-base">Client portal preview</CardTitle>
          <CardDescription>Live preview of the color and welcome message clients will see.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-lg border" style={{ '--primary': hexToHslTriple(primaryColor) } as React.CSSProperties}>
            <div className="flex items-center gap-2 border-b bg-background px-4 py-3">
              {logoUrl ? (
                <img src={logoUrl} alt="" className="h-6 w-6 rounded object-contain" onError={(e) => (e.currentTarget.style.display = 'none')} />
              ) : (
                <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-[10px] font-bold text-primary-foreground">{(name || 'L')[0]}</div>
              )}
              <span className="text-sm font-semibold">{name || 'Your company'}</span>
              <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">Client portal</span>
            </div>
            <div className="space-y-3 bg-muted/30 p-4">
              <p className="text-sm text-muted-foreground">{portalWelcomeMessage || 'Welcome message will appear here.'}</p>
              <div className="flex gap-2">
                <div className="rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">Primary button</div>
                <div className="rounded-full border px-3 py-1 text-xs">Secondary</div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  const can = useCan();
  return (
    <div>
      <PageHeader title="Settings" description="Team members, roles, security and organization details." />
      <Tabs defaultValue={can('users:read') ? 'users' : 'org'}>
        <TabsList>
          {can('users:read') && <TabsTrigger value="users">Users</TabsTrigger>}
          {can('roles:read') && <TabsTrigger value="roles">Roles &amp; Permissions</TabsTrigger>}
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="org">Organization</TabsTrigger>
          <TabsTrigger value="email">Email</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          {can('deals:read') && <TabsTrigger value="pipelines">Pipelines</TabsTrigger>}
          <TabsTrigger value="custom-fields">Custom Fields</TabsTrigger>
          {can('settings:manage') && <TabsTrigger value="api-keys">API Keys</TabsTrigger>}
          {can('settings:manage') && <TabsTrigger value="webhooks">Webhooks</TabsTrigger>}
          {can('settings:manage') && <TabsTrigger value="export">Export</TabsTrigger>}
          {can('audit:read') && <TabsTrigger value="audit">Audit Log</TabsTrigger>}
        </TabsList>
        {can('roles:read') && (
          <TabsContent value="roles">
            <RolesPermissionsPanel />
          </TabsContent>
        )}
        <TabsContent value="security">
          <SecurityPanel />
        </TabsContent>
        {can('users:read') && (
          <TabsContent value="users">
            <UsersPanel />
          </TabsContent>
        )}
        <TabsContent value="org">
          <OrgPanel />
        </TabsContent>
        <TabsContent value="email">
          <EmailPanel />
        </TabsContent>
        <TabsContent value="whatsapp">
          <WhatsappPanel />
        </TabsContent>
        {can('deals:read') && (
          <TabsContent value="pipelines">
            <PipelineEditor />
          </TabsContent>
        )}
        <TabsContent value="custom-fields">
          <CustomFieldsAdmin />
        </TabsContent>
        {can('settings:manage') && (
          <TabsContent value="api-keys">
            <ApiKeysPanel />
          </TabsContent>
        )}
        {can('settings:manage') && (
          <TabsContent value="webhooks">
            <WebhooksLogPanel />
          </TabsContent>
        )}
        {can('settings:manage') && (
          <TabsContent value="export">
            <DataExportPanel />
          </TabsContent>
        )}
        {can('audit:read') && (
          <TabsContent value="audit">
            <AuditLogPanel />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
