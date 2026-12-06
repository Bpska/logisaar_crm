import { useState } from 'react';
import { toast } from 'sonner';
import { Mail, MessageCircle, StickyNote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getErrorMessage } from '@/lib/api';
import type { Conversation } from '@/types';
import { useAddConversationNote, useSendEmailGeneric, useSendWhatsappGeneric } from './api';

type ComposerChannel = 'email' | 'whatsapp' | 'note';

/** Reply composer for a conversation's thread: switches between email / WhatsApp / an internal note. */
export function Composer({ conversation }: { conversation: Conversation }) {
  const [channel, setChannel] = useState<ComposerChannel>(conversation.channel === 'whatsapp' ? 'whatsapp' : 'email');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const sendEmail = useSendEmailGeneric(conversation.id);
  const sendWhatsapp = useSendWhatsappGeneric(conversation.id);
  const addNote = useAddConversationNote(conversation.id);
  const pending = sendEmail.isPending || sendWhatsapp.isPending || addNote.isPending;

  const to = conversation.participantAddress ?? '';
  const refs = { clientId: conversation.clientId ?? undefined, leadId: conversation.leadId ?? undefined, contactId: conversation.contactId ?? undefined };

  const reset = () => {
    setSubject('');
    setBody('');
  };

  const onSend = () => {
    if (!body.trim() && channel !== 'email') return;
    if (channel === 'note') {
      addNote.mutate(body, { onSuccess: reset, onError: (e) => toast.error(getErrorMessage(e)) });
      return;
    }
    if (channel === 'email') {
      if (!to) {
        toast.error('This conversation has no email address to reply to.');
        return;
      }
      sendEmail.mutate({ ...refs, to, subject: subject || conversation.subject || '(no subject)', html: body.replace(/\n/g, '<br/>') }, { onSuccess: reset, onError: (e) => toast.error(getErrorMessage(e)) });
      return;
    }
    if (!to) {
      toast.error('This conversation has no phone number to reply to.');
      return;
    }
    sendWhatsapp.mutate({ ...refs, to, text: body }, { onSuccess: reset, onError: (e) => toast.error(getErrorMessage(e)) });
  };

  return (
    <div className="space-y-2 border-t p-3">
      <Tabs value={channel} onValueChange={(v) => setChannel(v as ComposerChannel)}>
        <TabsList>
          <TabsTrigger value="email">
            <Mail className="mr-1 h-3.5 w-3.5" /> Email
          </TabsTrigger>
          <TabsTrigger value="whatsapp">
            <MessageCircle className="mr-1 h-3.5 w-3.5" /> WhatsApp
          </TabsTrigger>
          <TabsTrigger value="note">
            <StickyNote className="mr-1 h-3.5 w-3.5" /> Internal note
          </TabsTrigger>
        </TabsList>
      </Tabs>
      {channel === 'email' && <Input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />}
      <Textarea
        placeholder={channel === 'note' ? 'Write an internal note (not visible to the recipient)…' : `Write a ${channel === 'email' ? 'reply' : 'message'}…`}
        rows={3}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className="flex justify-end">
        <Button size="sm" onClick={onSend} disabled={pending || !body.trim()}>
          {pending ? 'Sending…' : channel === 'note' ? 'Add note' : 'Send'}
        </Button>
      </div>
    </div>
  );
}
