import { NotesPanel } from '@/features/notes/notes-panel';

export function ClientNotesTab({ clientId }: { clientId: string }) {
  return <NotesPanel entityType="client" entityId={clientId} />;
}
