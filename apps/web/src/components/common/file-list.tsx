import { Download, FileIcon, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatBytes, formatDate } from '@/lib/format';
import type { FileRecord } from '@/types';

export function FileList({ files, onDelete }: { files: FileRecord[]; onDelete?: (f: FileRecord) => void }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-3 px-4 py-3">
          <FileIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{f.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(f.size)} - {formatDate(f.createdAt)}
            </p>
          </div>
          {f.url && (
            <Button variant="ghost" size="icon" asChild aria-label={`Download ${f.name}`}>
              <a href={f.url} target="_blank" rel="noopener noreferrer" download>
                <Download />
              </a>
            </Button>
          )}
          {onDelete && (
            <Button variant="ghost" size="icon" onClick={() => onDelete(f)} aria-label={`Delete ${f.name}`}>
              <Trash2 />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
