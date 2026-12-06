import { useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { LEAD_IMPORT_FIELDS, LEAD_SOURCES } from '@logisaar/shared-types';
import type { DuplicateResolutionChoice, LeadImportField, LeadImportPreview, LeadImportResult } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import { useImportLeads, useImportPreview, useResolveImport } from './api';

const NONE = '__none__';
const FIELD_LABELS: Partial<Record<LeadImportField, string>> = { companyName: 'Company', estimatedValue: 'Budget (INR)', serviceInterest: 'Service interest', whatsappNumber: 'WhatsApp' };
const fieldLabel = (f: LeadImportField) => FIELD_LABELS[f] ?? humanize(f);

type Step = 'upload' | 'map' | 'review' | 'done';

/** Upload -> column mapping preview -> import -> duplicate review (keep / skip / merge). */
export function ImportLeadsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const preview = useImportPreview();
  const runImport = useImportLeads();
  const [file, setFile] = useState<File | null>(null);
  const [step, setStep] = useState<Step>('upload');
  const [info, setInfo] = useState<LeadImportPreview | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<LeadImportField, string>>>({});
  const [source, setSource] = useState<string>('other');
  const [result, setResult] = useState<LeadImportResult | null>(null);
  const [decisions, setDecisions] = useState<Record<string, DuplicateResolutionChoice>>({});
  const resolve = useResolveImport(result?.batchId);

  const reset = () => {
    setFile(null);
    setStep('upload');
    setInfo(null);
    setMapping({});
    setResult(null);
    setDecisions({});
  };
  const close = (o: boolean) => {
    if (!o) reset();
    onOpenChange(o);
  };

  const onPreview = () => {
    if (!file) return;
    preview.mutate(file, {
      onSuccess: (res) => {
        setInfo(res);
        setMapping(res.suggestedMapping);
        setStep('map');
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  };

  const onImport = () => {
    if (!file) return;
    runImport.mutate(
      { file, mapping, source },
      {
        onSuccess: (res) => {
          setResult(res);
          setDecisions(Object.fromEntries(res.duplicates.filter((d) => d.resolution === 'pending').map((d) => [d.id, d.matchedLeadId ? 'merge' : 'skip'])));
          setStep(res.duplicates.some((d) => d.resolution === 'pending') ? 'review' : 'done');
          toast.success(`Imported ${res.imported} lead${res.imported === 1 ? '' : 's'}`);
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );
  };

  const onResolve = () =>
    resolve.mutate(
      Object.entries(decisions).map(([duplicateId, action]) => ({ duplicateId, action })),
      {
        onSuccess: (res) => {
          setResult(res);
          setStep('done');
          toast.success('Duplicates resolved');
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );

  const mappingValid = !!(mapping.name || mapping.email || mapping.companyName);

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import leads</DialogTitle>
          <DialogDescription>CSV or Excel (.xlsx). Duplicates are matched by email, phone or similar name + company.</DialogDescription>
        </DialogHeader>

        {step === 'upload' && (
          <div className="space-y-2">
            <Label htmlFor="import-file">File</Label>
            <Input id="import-file" type="file" accept=".csv,.xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
        )}

        {step === 'map' && info && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {info.fileName}: {info.totalRows} row{info.totalRows === 1 ? '' : 's'}. Match your columns to lead fields.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {LEAD_IMPORT_FIELDS.map((f) => (
                <div key={f} className="flex items-center gap-2">
                  <Label className="w-32 shrink-0 text-sm" htmlFor={`map-${f}`}>
                    {fieldLabel(f)}
                  </Label>
                  <Select value={mapping[f] ?? NONE} onValueChange={(v) => setMapping((m) => ({ ...m, [f]: v === NONE ? undefined : v }))}>
                    <SelectTrigger id={`map-${f}`} aria-label={`Column for ${fieldLabel(f)}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Do not import</SelectItem>
                      {info.headers.map((h) => (
                        <SelectItem key={h} value={h}>
                          {h}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
              <div className="flex items-center gap-2">
                <Label className="w-32 shrink-0 text-sm">Default source</Label>
                <Select value={source} onValueChange={setSource}>
                  <SelectTrigger aria-label="Default source">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEAD_SOURCES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {humanize(s)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <Table aria-label="Preview">
                <TableHeader>
                  <TableRow>
                    {info.headers.map((h) => (
                      <TableHead key={h}>{h}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {info.rows.slice(0, 5).map((r, i) => (
                    <TableRow key={i}>
                      {info.headers.map((h) => (
                        <TableCell key={h} className="whitespace-nowrap text-xs">
                          {r[h]}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {!mappingValid && <p className="text-sm text-destructive">Map at least Name, Email or Company.</p>}
          </div>
        )}

        {(step === 'review' || step === 'done') && result && (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2 text-center text-sm">
              {[
                ['Imported', result.imported],
                ['Merged', result.merged],
                ['Skipped', result.skipped],
                ['Errors', result.errors.length],
              ].map(([label, n]) => (
                <div key={label} className="rounded-md border p-2">
                  <p className="text-lg font-semibold">{n}</p>
                  <p className="text-xs text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>
            {result.errors.length > 0 && (
              <ul className="max-h-24 overflow-y-auto text-xs text-destructive" aria-label="Import errors">
                {result.errors.map((e) => (
                  <li key={e.row}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            )}
            {step === 'review' && (
              <div className="rounded-md border">
                <Table aria-label="Possible duplicates">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Row</TableHead>
                      <TableHead>Imported</TableHead>
                      <TableHead>Existing lead</TableHead>
                      <TableHead>Match</TableHead>
                      <TableHead className="w-32">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.duplicates
                      .filter((d) => d.resolution === 'pending')
                      .map((d) => (
                        <TableRow key={d.id}>
                          <TableCell>{d.row}</TableCell>
                          <TableCell className="text-xs">
                            <p className="font-medium">{String(d.data.name ?? '')}</p>
                            <p className="text-muted-foreground">{String(d.data.email ?? d.data.phone ?? '')}</p>
                          </TableCell>
                          <TableCell className="text-xs">
                            {d.matchedLead ? (
                              <>
                                <p className="font-medium">{d.matchedLead.name}</p>
                                <p className="text-muted-foreground">{d.matchedLead.email ?? d.matchedLead.phone ?? d.matchedLead.companyName}</p>
                              </>
                            ) : (
                              '-'
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            {humanize(d.matchReason)}
                            {d.similarity < 1 ? ` (${Math.round(d.similarity * 100)}%)` : ''}
                          </TableCell>
                          <TableCell>
                            <Select value={decisions[d.id] ?? 'skip'} onValueChange={(v) => setDecisions((m) => ({ ...m, [d.id]: v as DuplicateResolutionChoice }))}>
                              <SelectTrigger aria-label={`Action for row ${d.row}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="skip">Skip</SelectItem>
                                <SelectItem value="keep">Keep both</SelectItem>
                                {d.matchedLead && <SelectItem value="merge">Merge</SelectItem>}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {step === 'upload' && (
            <Button onClick={onPreview} disabled={!file || preview.isPending}>
              {preview.isPending ? <Loader2 className="animate-spin" /> : <FileUp />} Preview
            </Button>
          )}
          {step === 'map' && (
            <>
              <Button variant="outline" onClick={reset}>
                Back
              </Button>
              <Button onClick={onImport} disabled={!mappingValid || runImport.isPending}>
                {runImport.isPending && <Loader2 className="animate-spin" />} Import {info?.totalRows ?? ''} rows
              </Button>
            </>
          )}
          {step === 'review' && (
            <Button onClick={onResolve} disabled={resolve.isPending}>
              {resolve.isPending && <Loader2 className="animate-spin" />} Apply decisions
            </Button>
          )}
          {step === 'done' && <Button onClick={() => close(false)}>Done</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
