import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { API_URL, getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

const ENTITIES = ['leads', 'clients', 'deals', 'projects', 'tasks', 'invoices'];

/** A download needs the Authorization header, which a plain `<a href>` can't send — fetch the
 * file as a blob instead and hand the browser an object URL to save. */
async function download(path: string, fileName: string) {
  try {
    const res = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${useAuthStore.getState().accessToken ?? ''}` } });
    if (!res.ok) throw new Error(`Export failed (${res.status})`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    toast.error(getErrorMessage(e, 'Export failed'));
  }
}

export function DataExportPanel() {
  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Export your data</CardTitle>
        <CardDescription>CSV exports of this organization's records, or everything at once as a zip.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {ENTITIES.map((e) => (
            <Button key={e} variant="outline" size="sm" onClick={() => void download(`/export/${e}`, `${e}.csv`)}>
              <Download className="mr-1 h-3.5 w-3.5" /> {e}.csv
            </Button>
          ))}
        </div>
        <Button onClick={() => void download('/export/all.zip', 'logisaar-export.zip')}>
          <Download className="mr-1 h-4 w-4" /> Download everything (.zip)
        </Button>
      </CardContent>
    </Card>
  );
}
