import { useMemo, useState } from 'react';
import { Mail, MessageCircle, Phone, Send, StickyNote, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';
import type { Channel } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { RichTextEditor } from '@/components/common/rich-text-editor';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, fullName, humanize } from '@/lib/format';
import { Can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { Client, Message } from '@/types';
import {
  toTimeline,
  useAddNote,
  useConversations,
  useEmailTemplates,
  useSendEmail,
  useSendWhatsapp,
  useWhatsappTemplates,
} from '@/features/comms/api';
import { useClientContacts } from '../api';

const ICONS: Record<Channel, LucideIcon> = { email: Mail, whatsapp: MessageCircle, call: Phone, note: StickyNote };

export function MessageBubble({ m }: { m: Message }) {
  const Icon = ICONS[m.channel] ?? StickyNote;
  const outbound = m.direction === 'outbound';
  return (
    <li className={cn('flex gap-3', outbound && 'flex-row-reverse')}>
      <div className={cn('mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', m.channel === 'whatsapp' ? 'bg-success/15 text-success' : 'bg-accent text-accent-foreground')}>
        <Icon className="h-4 w-4" />
      </div>
      <div className={cn('max-w-[80%] rounded-lg border p-3 text-sm', outbound ? 'bg-accent/40' : 'bg-card')}>
        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{humanize(m.channel)}</span>
          <span>{outbound ? 'Sent' : 'Received'}</span>
          {m.author && <span>by {fullName(m.author)}</span>}
          <span>{formatDateTime(m.sentAt ?? m.createdAt)}</span>
          {m.status && m.channel !== 'note' && <span className="rounded bg-muted px-1.5">{humanize(m.status)}</span>}
        </div>
        {m.subject && <p className="mb-1 font-medium">{m.subject}</p>}
        {m.bodyHtml ? <div className="email-html" dangerouslySetInnerHTML={{ __html: sanitizeHtml(m.bodyHtml) }} /> : <p className="whitespace-pre-wrap">{m.body}</p>}
      </div>
    </li>
  );
}

/** Minimal allow-list sanitiser for message HTML (we render server-stored email bodies). */
export function sanitizeHtml(html: string): string {
  if (typeof DOMParser === 'undefined') return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const allowed = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'UL', 'OL', 'LI', 'A', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'SPAN', 'DIV']);
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (!allowed.has(child.tagName)) {
        child.replaceWith(...Array.from(child.childNodes));
        continue;
      }
      for (const attr of Array.from(child.attributes)) {
        const keep = child.tagName === 'A' && attr.name === 'href' && /^(https?:|mailto:)/i.test(attr.value);
        if (!keep) child.removeAttribute(attr.name);
      }
      if (child.tagName === 'A') child.setAttribute('rel', 'noopener noreferrer');
      walk(child);
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

function EmailComposer({ client }: { client: Client }) {
  const contacts = useClientContacts(client.id);
  const templates = useEmailTemplates();
  const send = useSendEmail(client.id);
  const primary = useMemo(() => contacts.data?.data.find((c) => c.isPrimary) ?? contacts.data?.data[0], [contacts.data]);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [templateId, setTemplateId] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const recipient = to || primary?.email || client.email || '';

  const applyTemplate = (id: string) => {
    const t = templates.data?.data.find((x) => x.id === id);
    setTemplateId(id);
    if (t) {
      setSubject(t.subject ?? '');
      setHtml(t.bodyHtml ?? '');
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(recipient)) return setError('Enter a valid recipient email');
    if (!subject.trim()) return setError('Subject is required');
    if (!html.trim()) return setError('Message body is empty');
    setError(null);
    send.mutate(
      { clientId: client.id, contactId: primary?.id, to: recipient, subject: subject.trim(), html, templateId },
      {
        onSuccess: () => {
          toast.success('Email sent');
          setSubject('');
          setHtml('');
          setTemplateId(undefined);
        },
        onError: (err) => toast.error(getErrorMessage(err)),
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="To" htmlFor="email-to">
          <Input id="email-to" type="email" value={recipient} onChange={(e) => setTo(e.target.value)} />
        </FormField>
        <FormField label="Template">
          <Select value={templateId ?? ''} onValueChange={applyTemplate}>
            <SelectTrigger aria-label="Email template">
              <SelectValue placeholder="Choose a template (optional)" />
            </SelectTrigger>
            <SelectContent>
              {templates.data?.data.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
              {!templates.data?.data.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No templates</div>}
            </SelectContent>
          </Select>
        </FormField>
      </div>
      <FormField label="Subject" htmlFor="email-subject">
        <Input id="email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      </FormField>
      <RichTextEditor value={html} onChange={setHtml} />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={send.isPending}>
          <Send /> Send email
        </Button>
      </div>
    </form>
  );
}

function WhatsappComposer({ client }: { client: Client }) {
  const contacts = useClientContacts(client.id);
  const templates = useWhatsappTemplates();
  const send = useSendWhatsapp(client.id);
  const primary = contacts.data?.data.find((c) => c.isPrimary) ?? contacts.data?.data[0];
  const [to, setTo] = useState('');
  const [mode, setMode] = useState<'template' | 'text'>('text');
  const [templateName, setTemplateName] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recipient = to || primary?.whatsappNumber || primary?.phone || client.phone || '';
  const approved = templates.data?.data.filter((t) => !t.approvalStatus || t.approvalStatus === 'approved') ?? [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) return setError('Recipient number is required');
    if (mode === 'template' && !templateName) return setError('Choose a template');
    if (mode === 'text' && !text.trim()) return setError('Message is empty');
    setError(null);
    send.mutate(
      { clientId: client.id, to: recipient.trim(), ...(mode === 'template' ? { templateName } : { text: text.trim() }) },
      {
        onSuccess: () => {
          toast.success('WhatsApp message sent');
          setText('');
        },
        onError: (err) => toast.error(getErrorMessage(err)),
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="WhatsApp number" htmlFor="wa-to" hint="Include country code, e.g. +919876543210">
          <Input id="wa-to" value={recipient} onChange={(e) => setTo(e.target.value)} />
        </FormField>
        <FormField label="Message type">
          <Select value={mode} onValueChange={(v) => setMode(v as 'template' | 'text')}>
            <SelectTrigger aria-label="Message type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text">Free text (within 24h window)</SelectItem>
              <SelectItem value="template">Approved template</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </div>
      {mode === 'template' ? (
        <FormField label="Template">
          <Select value={templateName} onValueChange={setTemplateName}>
            <SelectTrigger aria-label="WhatsApp template">
              <SelectValue placeholder="Choose a template" />
            </SelectTrigger>
            <SelectContent>
              {approved.map((t) => (
                <SelectItem key={t.id} value={t.name}>
                  {t.name}
                </SelectItem>
              ))}
              {!approved.length && <div className="px-2 py-1.5 text-sm text-muted-foreground">No approved templates</div>}
            </SelectContent>
          </Select>
        </FormField>
      ) : (
        <Textarea rows={4} placeholder="Type a message..." value={text} onChange={(e) => setText(e.target.value)} aria-label="WhatsApp message" />
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={send.isPending}>
          <Send /> Send WhatsApp
        </Button>
      </div>
    </form>
  );
}

function NoteComposer({ clientId }: { clientId: string }) {
  const add = useAddNote(clientId);
  const [body, setBody] = useState('');
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        add.mutate(body.trim(), { onSuccess: () => setBody(''), onError: (err) => toast.error(getErrorMessage(err)) });
      }}
    >
      <Textarea rows={4} placeholder="Add an internal note..." value={body} onChange={(e) => setBody(e.target.value)} aria-label="Internal note" />
      <div className="flex justify-end">
        <Button type="submit" disabled={add.isPending || !body.trim()}>
          Save note
        </Button>
      </div>
    </form>
  );
}

export function CommunicationTab({ client }: { client: Client }) {
  const { data, isLoading, error, refetch } = useConversations(client.id);
  const timeline = useMemo(() => toTimeline(data?.data), [data]);

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Conversation</CardTitle>
        </CardHeader>
        <CardContent>
          {error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : isLoading ? (
            <Skeleton className="h-48" />
          ) : timeline.length === 0 ? (
            <EmptyState icon={MessageCircle} title="No messages yet" description="Emails, WhatsApp messages and notes will show up here." />
          ) : (
            <ul className="space-y-4">
              {timeline.map((m) => (
                <MessageBubble key={m.id} m={m} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Can permission="comms:write">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Compose</CardTitle>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="email">
              <TabsList>
                <TabsTrigger value="email">Email</TabsTrigger>
                <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
                <TabsTrigger value="note">Note</TabsTrigger>
              </TabsList>
              <TabsContent value="email">
                <EmailComposer client={client} />
              </TabsContent>
              <TabsContent value="whatsapp">
                <WhatsappComposer client={client} />
              </TabsContent>
              <TabsContent value="note">
                <NoteComposer clientId={client.id} />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </Can>
    </div>
  );
}
