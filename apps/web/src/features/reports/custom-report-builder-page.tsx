import { useMemo, useState } from 'react';
import { Download, FolderOpen, Pencil, Play, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { getErrorMessage } from '@/lib/api';
import { humanize, timeAgo } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import {
  exportCustomReport,
  exportSavedCustomReport,
  useCreateCustomReport,
  useCustomReportEntities,
  useCustomReports,
  useDeleteCustomReport,
  useRunCustomReport,
  useRunSavedCustomReport,
  useUpdateCustomReport,
} from './api';
import { OP_LABELS, allowedOps, buildFilters, formatCell, isNumericKind, newFilterRow, parseFilters, type FilterRow } from './custom-report-model';
import { ReportSection, selectClass } from './report-ui';
import type { CustomReport, CustomReportEntity, CustomReportEntityField, CustomReportResult, ReportFormat, RunCustomReportInput } from './types';

/** `estimatedValue_sum` -> "Estimated value (sum)". */
export function columnLabel(col: string): string {
  const [base, suffix] = col.endsWith('_sum') ? [col.slice(0, -4), ' (sum)'] : [col, ''];
  const words = base.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return humanize(words) + suffix;
}

function FilterValueInput({ field, row, onChange }: { field: CustomReportEntityField | undefined; row: FilterRow; onChange: (v: string) => void }) {
  const common = { 'aria-label': 'Filter value', value: row.value, onChange: (e: { target: { value: string } }) => onChange(e.target.value) };
  if (!field) return <Input {...common} disabled placeholder="Value" />;
  if (row.op === 'in') {
    return <Input {...common} placeholder={field.values ? field.values.slice(0, 3).join(', ') : 'Comma-separated values'} title={field.values?.join(', ')} />;
  }
  if (field.kind === 'enum') {
    return (
      <select className={`${selectClass} w-full`} {...common}>
        <option value="">Select…</option>
        {field.values?.map((v) => (
          <option key={v} value={v}>
            {humanize(v)}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === 'boolean') {
    return (
      <select className={`${selectClass} w-full`} {...common}>
        <option value="">Select…</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>
    );
  }
  if (field.kind === 'date') return <Input type="date" {...common} />;
  if (isNumericKind(field.kind)) return <Input type="number" {...common} />;
  return <Input {...common} placeholder={field.kind === 'uuid' ? 'UUID' : 'Value'} />;
}

function ResultsTable({ result }: { result: CustomReportResult }) {
  if (result.rows.length === 0) return <EmptyState title="No matching rows" description="Adjust the filters and run again." />;
  return (
    <div className="max-h-[480px] overflow-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            {result.columns.map((c) => (
              <TableHead key={c} className="whitespace-nowrap">
                {columnLabel(c)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.rows.map((row, i) => (
            <TableRow key={i}>
              {result.columns.map((c) => (
                <TableCell key={c} className="whitespace-nowrap tabular-nums">
                  {formatCell(row[c])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RenameDialog({ report, onClose }: { report: CustomReport | null; onClose: () => void }) {
  const update = useUpdateCustomReport();
  const [name, setName] = useState(report?.name ?? '');
  const submit = () =>
    report &&
    update.mutate(
      { id: report.id, name: name.trim() },
      {
        onSuccess: () => {
          toast.success('Report renamed');
          onClose();
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );
  return (
    <Dialog open={!!report} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename report</DialogTitle>
        </DialogHeader>
        <Input aria-label="Report name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!name.trim() || update.isPending} onClick={submit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SavedReports({ entities, onOpen, onResult }: { entities: CustomReportEntity[]; onOpen: (r: CustomReport) => void; onResult: (r: CustomReport, res: CustomReportResult) => void }) {
  const can = useCan();
  const { data, isLoading, error, refetch } = useCustomReports();
  const runSaved = useRunSavedCustomReport();
  const del = useDeleteCustomReport();
  const [renaming, setRenaming] = useState<CustomReport | null>(null);
  const [deleting, setDeleting] = useState<CustomReport | null>(null);
  const allowed = new Set(entities.map((e) => e.entity));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Saved reports</CardTitle>
        <CardDescription>Named definitions you can re-run or schedule.</CardDescription>
      </CardHeader>
      <CardContent>
        {error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : isLoading ? (
          <Skeleton className="h-32" />
        ) : !data?.data.length ? (
          <p className="text-sm text-muted-foreground">No saved reports yet.</p>
        ) : (
          <ul className="divide-y">
            {data.data.map((r) => (
              <li key={r.id} className="space-y-1.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">{r.name}</span>
                  <Badge variant="secondary">{humanize(r.entity)}</Badge>
                </div>
                <p className="text-xs text-muted-foreground">Updated {timeAgo(r.updatedAt)}</p>
                <div className="flex flex-wrap gap-1">
                  <Button size="sm" variant="ghost" aria-label={`Open ${r.name}`} disabled={!allowed.has(r.entity)} onClick={() => onOpen(r)}>
                    <FolderOpen /> Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Run ${r.name}`}
                    disabled={runSaved.isPending}
                    onClick={() => runSaved.mutate(r.id, { onSuccess: (res) => onResult(r, res), onError: (e) => toast.error(getErrorMessage(e)) })}
                  >
                    <Play /> Run
                  </Button>
                  <Button size="sm" variant="ghost" aria-label={`Export ${r.name} as CSV`} onClick={() => exportSavedCustomReport(r, 'csv').catch((e) => toast.error(getErrorMessage(e)))}>
                    <Download /> CSV
                  </Button>
                  {can('reports:write') && (
                    <Button size="sm" variant="ghost" aria-label={`Rename ${r.name}`} onClick={() => setRenaming(r)}>
                      <Pencil />
                    </Button>
                  )}
                  {can('reports:delete') && (
                    <Button size="sm" variant="ghost" aria-label={`Delete ${r.name}`} onClick={() => setDeleting(r)}>
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <RenameDialog key={renaming?.id ?? 'none'} report={renaming} onClose={() => setRenaming(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete saved report?"
        description={deleting ? `"${deleting.name}" will be removed. Schedules that use it will stop working.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Report deleted');
              setDeleting(null);
            },
            onError: (e) => toast.error(getErrorMessage(e)),
          })
        }
      />
    </Card>
  );
}

export default function CustomReportBuilderPage() {
  const can = useCan();
  const entitiesQuery = useCustomReportEntities();
  const entities = useMemo(() => entitiesQuery.data ?? [], [entitiesQuery.data]);
  const [entityName, setEntityName] = useState<string>('');
  const [fields, setFields] = useState<string[]>([]);
  const [filters, setFilters] = useState<FilterRow[]>([]);
  const [groupBy, setGroupBy] = useState('');
  const [name, setName] = useState('');
  const [loaded, setLoaded] = useState<CustomReport | null>(null);
  const [result, setResult] = useState<CustomReportResult | null>(null);
  const [exporting, setExporting] = useState<ReportFormat | null>(null);
  const run = useRunCustomReport();
  const create = useCreateCustomReport();
  const update = useUpdateCustomReport();

  const entity = entities.find((e) => e.entity === entityName) ?? entities[0];
  const fieldMap = useMemo(() => new Map(entity?.fields.map((f) => [f.name, f]) ?? []), [entity]);

  const reset = (next: CustomReportEntity | undefined) => {
    setEntityName(next?.entity ?? '');
    setFields([]);
    setFilters([]);
    setGroupBy('');
    setResult(null);
    setLoaded(null);
    setName('');
  };

  if (entitiesQuery.error) return <ErrorState error={entitiesQuery.error} onRetry={() => entitiesQuery.refetch()} />;
  if (entitiesQuery.isLoading) return <Skeleton className="h-96" />;
  if (!entity) return <EmptyState title="Nothing to report on" description="You don't have read access to any reportable records." />;

  const definition = (): RunCustomReportInput => ({
    entity: entity.entity,
    fields: entity.fields.map((f) => f.name).filter((f) => fields.includes(f)),
    filters: buildFilters(filters, entity.fields),
    groupBy: groupBy || undefined,
  });

  const toggleField = (f: string) => setFields((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));
  const updateFilter = (id: string, patch: Partial<FilterRow>) => setFilters((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const onRun = () => {
    run.mutate(definition(), { onSuccess: setResult, onError: (e) => toast.error(getErrorMessage(e)) });
  };

  const onExport = (format: ReportFormat) => {
    setExporting(format);
    exportCustomReport(definition(), format)
      .catch((e) => toast.error(getErrorMessage(e)))
      .finally(() => setExporting(null));
  };

  const onSave = () => {
    const def = definition();
    const body = { ...def, name: name.trim() };
    if (loaded) {
      update.mutate(
        { id: loaded.id, ...body, filters: def.filters ?? {}, groupBy: def.groupBy ?? '' },
        {
          onSuccess: (r) => {
            setLoaded(r);
            toast.success('Report updated');
          },
          onError: (e) => toast.error(getErrorMessage(e)),
        },
      );
    } else {
      create.mutate(body, {
        onSuccess: (r) => {
          setLoaded(r);
          toast.success('Report saved');
        },
        onError: (e) => toast.error(getErrorMessage(e)),
      });
    }
  };

  const openSaved = (r: CustomReport) => {
    setEntityName(r.entity);
    setFields(r.fields);
    setFilters(parseFilters(r.filters));
    setGroupBy(r.groupBy ?? '');
    setName(r.name);
    setLoaded(r);
    setResult(null);
  };

  const numericFields = entity.fields.filter((f) => isNumericKind(f.kind));
  const canRun = fields.length > 0;

  return (
    <ReportSection title="Custom report builder" description="Pick a record type, columns and filters, then run, export or save it.">
      <div className="grid gap-4 xl:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
              <div>
                <CardTitle>{loaded ? loaded.name : 'New report'}</CardTitle>
                <CardDescription>{loaded ? 'Editing a saved report' : 'Ad-hoc query'}</CardDescription>
              </div>
              {loaded && (
                <Button variant="ghost" size="sm" onClick={() => reset(entity)}>
                  <X /> Close
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="cr-entity">Record type</Label>
                <select id="cr-entity" className={`${selectClass} w-full sm:w-60`} value={entity.entity} onChange={(e) => reset(entities.find((x) => x.entity === e.target.value))}>
                  {entities.map((e) => (
                    <option key={e.entity} value={e.entity}>
                      {humanize(e.entity)}
                    </option>
                  ))}
                </select>
              </div>

              <fieldset className="space-y-2">
                <div className="flex items-center justify-between">
                  <legend className="text-sm font-medium">Columns</legend>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => setFields(entity.fields.map((f) => f.name))}>
                      All
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setFields([])}>
                      None
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-4">
                  {entity.fields.map((f) => (
                    <label key={f.name} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" className="h-4 w-4 accent-primary" checked={fields.includes(f.name)} onChange={() => toggleField(f.name)} />
                      <span className="truncate">{columnLabel(f.name)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Filters</legend>
                {filters.map((r) => {
                  const field = fieldMap.get(r.field);
                  const ops = field ? allowedOps(field.kind) : (['eq'] as const);
                  return (
                    <div key={r.id} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_150px_minmax(0,1fr)_auto]">
                      <select
                        aria-label="Filter field"
                        className={selectClass}
                        value={r.field}
                        onChange={(e) => {
                          const f = fieldMap.get(e.target.value);
                          updateFilter(r.id, { field: e.target.value, op: f ? allowedOps(f.kind)[0] : 'eq', value: '' });
                        }}
                      >
                        <option value="">Field…</option>
                        {entity.fields.map((f) => (
                          <option key={f.name} value={f.name}>
                            {columnLabel(f.name)}
                          </option>
                        ))}
                      </select>
                      <select aria-label="Filter operator" className={selectClass} value={r.op} onChange={(e) => updateFilter(r.id, { op: e.target.value as FilterRow['op'], value: '' })}>
                        {ops.map((op) => (
                          <option key={op} value={op}>
                            {OP_LABELS[op]}
                          </option>
                        ))}
                      </select>
                      <FilterValueInput field={field} row={r} onChange={(value) => updateFilter(r.id, { value })} />
                      <Button variant="ghost" size="icon" aria-label="Remove filter" onClick={() => setFilters((rows) => rows.filter((x) => x.id !== r.id))}>
                        <X />
                      </Button>
                    </div>
                  );
                })}
                <Button variant="outline" size="sm" onClick={() => setFilters((rows) => [...rows, newFilterRow()])}>
                  <Plus /> Add filter
                </Button>
              </fieldset>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="cr-group">Group by</Label>
                  <select id="cr-group" className={`${selectClass} w-full`} value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                    <option value="">No grouping</option>
                    {entity.fields
                      .filter((f) => f.groupable)
                      .map((f) => (
                        <option key={f.name} value={f.name}>
                          {columnLabel(f.name)}
                        </option>
                      ))}
                  </select>
                </div>
                {groupBy && numericFields.length > 0 && (
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">Sum per group</legend>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                      {numericFields.map((f) => (
                        <label key={f.name} className="flex items-center gap-2 text-sm">
                          <input type="checkbox" className="h-4 w-4 accent-primary" checked={fields.includes(f.name)} onChange={() => toggleField(f.name)} />
                          {columnLabel(f.name)}
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">Grouped results show a count plus the sum of each numeric column selected.</p>
                  </fieldset>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                <Button onClick={onRun} disabled={!canRun || run.isPending}>
                  <Play /> {run.isPending ? 'Running…' : 'Run'}
                </Button>
                <Button variant="outline" onClick={() => onExport('csv')} disabled={!canRun || exporting !== null}>
                  <Download /> CSV
                </Button>
                <Button variant="outline" onClick={() => onExport('pdf')} disabled={!canRun || exporting !== null}>
                  <Download /> PDF
                </Button>
                {can('reports:write') && (
                  <div className="ml-auto flex items-center gap-2">
                    <Input aria-label="Report name" placeholder="Report name" className="w-48" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
                    <Button variant="secondary" onClick={onSave} disabled={!canRun || !name.trim() || create.isPending || update.isPending}>
                      <Save /> {loaded ? 'Update' : 'Save'}
                    </Button>
                  </div>
                )}
                {!canRun && <p className="w-full text-xs text-muted-foreground">Select at least one column.</p>}
              </div>
            </CardContent>
          </Card>

          {result && (
            <Card>
              <CardHeader>
                <CardTitle>Results</CardTitle>
                <CardDescription>
                  {result.rowCount} {result.groupBy ? 'groups' : 'rows'}
                  {result.truncated && ' · truncated at the row limit; narrow the filters or export'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ResultsTable result={result} />
              </CardContent>
            </Card>
          )}
        </div>
        <SavedReports
          entities={entities}
          onOpen={openSaved}
          onResult={(r, res) => {
            openSaved(r);
            setResult(res);
          }}
        />
      </div>
    </ReportSection>
  );
}
