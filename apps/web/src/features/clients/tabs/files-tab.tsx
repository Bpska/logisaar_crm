import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FileList } from '@/components/common/file-list';
import { useDeleteFile, useFiles, useUploadFile } from '@/features/files/api';
import { getErrorMessage } from '@/lib/api';
import { Can, useCan } from '@/lib/permissions';

export function FilesTab({ clientId }: { clientId: string }) {
  const { data, isLoading, error, refetch } = useFiles('client', clientId);
  const upload = useUploadFile('client', clientId);
  const del = useDeleteFile('client', clientId);
  const input = useRef<HTMLInputElement>(null);
  const can = useCan();

  const onFiles = async (list: FileList | null) => {
    if (!list) return;
    for (const f of Array.from(list)) {
      try {
        await upload.mutateAsync(f);
        toast.success(`Uploaded ${f.name}`);
      } catch (e) {
        toast.error(`${f.name}: ${getErrorMessage(e)}`);
      }
    }
    if (input.current) input.current.value = '';
  };

  return (
    <div className="space-y-4">
      <Can permission="files:write">
        <div className="flex justify-end">
          <input ref={input} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} data-testid="file-input" />
          <Button onClick={() => input.current?.click()} disabled={upload.isPending}>
            <Upload /> Upload files
          </Button>
        </div>
      </Can>
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <Skeleton className="h-40" />
      ) : data?.data.length ? (
        <FileList files={data.data} onDelete={can('files:delete') ? (f) => del.mutate(f.id, { onError: (e) => toast.error(getErrorMessage(e)) }) : undefined} />
      ) : (
        <EmptyState title="No files" description="Upload contracts, brand assets and deliverables." />
      )}
    </div>
  );
}
