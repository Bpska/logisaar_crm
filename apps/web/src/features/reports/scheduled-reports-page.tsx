import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CalendarClock, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState, ErrorState } from '@/components/common/empty-state';
import { FormField } from '@/components/common/form-field';
import { TableSkeleton } from '@/components/common/table-skeleton';
import { getErrorMessage } from '@/lib/api';
import { formatDateTime, humanize, timeAgo } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useCreateScheduledReport, useCustomReports, useDeleteScheduledReport, useRunScheduledReport, useScheduledReports, useUpdateScheduledReport } from './api';
import { ReportSection, selectClass } from './report-ui';
import {
  MAX_RANGE_DAYS,
  MAX_RECIPIENTS,
  RANGED_REPORT_TYPES,
  REPORT_FORMATS,
  REPORT_FREQUENCIES,
  SCHEDULABLE_REPORT_LABELS,
  SCHEDULABLE_REPORT_TYPES,
  type ScheduledReport,
  type ScheduledReportInput,
} from './types';

export const splitRecipients = (s: string): string[] =>
  s
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter(Boolean);

const email = z.string().email();

const schema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(200),
    reportType: z.enum(SCHEDULABLE_REPORT_TYPES),
    customReportId: z.string(),
    rangeDays: z.string(),
    recipients: z.string(),
    frequency: z.enum(REPORT_FREQUENCIES),
    format: z.enum(REPORT_FORMATS),
    nextRunAt: z.string(),
  })
  .superRefine((v, ctx) => {
    const list = splitRecipients(v.recipients);
    if (list.length === 0) ctx.addIssue({ code: 'custom', path: ['recipients'], message: 'Add at least one recipient' });
    else if (list.length > MAX_RECIPIENTS) ctx.addIssue({ code: 'custom', path: ['recipients'], message: `At most ${MAX_RECIPIENTS} recipients` });
    else {
      const bad = list.filter((e) => !email.safeParse(e).success);
      if (bad.length) ctx.addIssue({ code: 'custom', path: ['recipients'], message: `Invalid email: ${bad.join(', ')}` });
    }
    if (v.reportType === 'custom' && !v.customReportId) ctx.addIssue({ code: 'custom', path: ['customReportId'], message: 'Pick a saved custom report' });
    if (v.rangeDays !== '' && RANGED_REPORT_TYPES.includes(v.reportType)) {
      const n = Number(v.rangeDays);
      if (!Number.isInteger(n) || n < 1 || n > MAX_RANGE_DAYS) ctx.addIssue({ code: 'custom', path: ['rangeDays'], message: `Whole number of days, 1-${MAX_RANGE_DAYS}` });
    }
    if (v.nextRunAt && Number.isNaN(new Date(v.nextRunAt).getTime())) ctx.addIssue({ code: 'custom', path: ['nextRunAt'], message: 'Invalid date' });
  });

type Values = z.infer<typeof schema>;

/** ISO -> value for <input type="datetime-local"> (local time, minute precision). */
const toLocalInput = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const defaultsFor = (s: ScheduledReport | null): Values => ({
  name: s?.name ?? '',
  reportType: s?.reportType ?? 'sales',
  customReportId: typeof s?.filters?.customReportId === 'string' ? s.filters.customReportId : '',
  rangeDays: typeof s?.filters?.rangeDays === 'number' ? String(s.filters.rangeDays) : '',
  recipients: s?.recipients.join(', ') ?? '',
  frequency: s?.frequency ?? 'weekly',
  format: s?.format ?? 'pdf',
  nextRunAt: s ? toLocalInput(s.nextRunAt) : '',
});

/** Form values -> API body. On edit, `filters: {}` clears a previous range / custom id. */
export function toScheduleInput(v: Values, opts: { editing: boolean; nextRunAtChanged: boolean }): ScheduledReportInput {
  let filters: Record<string, unknown> | undefined;
  if (v.reportType === 'custom') filters = { customReportId: v.customReportId };
  else if (RANGED_REPORT_TYPES.includes(v.reportType) && v.rangeDays !== '') filters = { rangeDays: Number(v.rangeDays) };
  else if (opts.editing) filters = {};
  return {
    name: v.name.trim(),
    reportType: v.reportType,
    ...(filters ? { filters } : {}),
    recipients: splitRecipients(v.recipients),
    frequency: v.frequency,
    format: v.format,
    ...(v.nextRunAt && (!opts.editing || opts.nextRunAtChanged) ? { nextRunAt: new Date(v.nextRunAt).toISOString() } : {}),
  };
}

function ScheduleFormDialog({ open, schedule, onClose }: { open: boolean; schedule: ScheduledReport | null; onClose: () => void }) {
  const create = useCreateScheduledReport();
  const update = useUpdateScheduledReport();
  const customReports = useCustomReports();
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaultsFor(schedule) });
  const reportType = watch('reportType');

  const onSubmit = handleSubmit(async (v) => {
    const body = toScheduleInput(v, { editing: !!schedule, nextRunAtChanged: !!dirtyFields.nextRunAt });
    try {
      if (schedule) await update.mutateAsync({ id: schedule.id, ...body });
      else await create.mutateAsync(body);
      toast.success(schedule ? 'Schedule updated' : 'Report scheduled');
      onClose();
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{schedule ? 'Edit schedule' : 'Schedule a report'}</DialogTitle>
          <DialogDescription>The report is generated with your permissions and emailed as an attachment.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="Name" htmlFor="sr-name" error={errors.name?.message}>
            <Input id="sr-name" {...register('name')} />
          </FormField>
          <FormField label="Report" htmlFor="sr-type" error={errors.reportType?.message}>
            <select id="sr-type" className={`${selectClass} w-full`} {...register('reportType')}>
              {SCHEDULABLE_REPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {SCHEDULABLE_REPORT_LABELS[t]}
                </option>
              ))}
            </select>
          </FormField>
          {reportType === 'custom' && (
            <FormField label="Saved custom report" htmlFor="sr-custom" error={errors.customReportId?.message}>
              <select id="sr-custom" className={`${selectClass} w-full`} {...register('customReportId')}>
                <option value="">Select…</option>
                {customReports.data?.data.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </FormField>
          )}
          {RANGED_REPORT_TYPES.includes(reportType) && (
            <FormField label="Range (days)" htmlFor="sr-range" error={errors.rangeDays?.message} hint="Window ending at run time. Leave empty for the report's default.">
              <Input id="sr-range" type="number" min={1} max={MAX_RANGE_DAYS} {...register('rangeDays')} />
            </FormField>
          )}
          <FormField label="Recipients" htmlFor="sr-recipients" error={errors.recipients?.message} hint={`Comma or newline separated, up to ${MAX_RECIPIENTS}.`}>
            <Textarea id="sr-recipients" rows={2} {...register('recipients')} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Frequency" htmlFor="sr-frequency">
              <select id="sr-frequency" className={`${selectClass} w-full`} {...register('frequency')}>
                {REPORT_FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {humanize(f)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Format" htmlFor="sr-format">
              <select id="sr-format" className={`${selectClass} w-full`} {...register('format')}>
                {REPORT_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f.toUpperCase()}
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <FormField label={schedule ? 'Next run' : 'First run'} htmlFor="sr-next" error={errors.nextRunAt?.message} hint={schedule ? undefined : 'Optional. Default: one period from now.'}>
            <Input id="sr-next" type="datetime-local" {...register('nextRunAt')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {schedule ? 'Save changes' : 'Create schedule'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function ScheduledReportsPage() {
  const can = useCan();
  const { data, isLoading, error, refetch } = useScheduledReports();
  const customReports = useCustomReports();
  const runNow = useRunScheduledReport();
  const del = useDeleteScheduledReport();
  const [editing, setEditing] = useState<ScheduledReport | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<ScheduledReport | null>(null);
  const customNames = new Map(customReports.data?.data.map((r) => [r.id, r.name]) ?? []);

  const openForm = (s: ScheduledReport | null) => {
    setEditing(s);
    setFormOpen(true);
  };

  const reportLabel = (s: ScheduledReport) => {
    if (s.reportType === 'custom') {
      const id = s.filters?.customReportId;
      return `Custom: ${(typeof id === 'string' && customNames.get(id)) || 'saved report'}`;
    }
    const days = s.filters?.rangeDays;
    return `${SCHEDULABLE_REPORT_LABELS[s.reportType] ?? humanize(s.reportType)}${typeof days === 'number' ? ` · last ${days}d` : ''}`;
  };

  return (
    <ReportSection
      title="Scheduled reports"
      description="Reports emailed to a recipient list daily, weekly or monthly."
      filters={
        can('reports:write') && (
          <Button onClick={() => openForm(null)}>
            <Plus /> New schedule
          </Button>
        )
      }
    >
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : !isLoading && !data?.data.length ? (
        <EmptyState icon={CalendarClock} title="No scheduled reports" description="Schedule any report to be emailed as CSV or PDF on a regular cadence." />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Report</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Recipients</TableHead>
                <TableHead>Last run</TableHead>
                <TableHead>Next run</TableHead>
                <TableHead className="w-0" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableSkeleton rows={3} cols={7} />
              ) : (
                data?.data.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell>{reportLabel(s)}</TableCell>
                    <TableCell>
                      {humanize(s.frequency)} <Badge variant="outline">{s.format.toUpperCase()}</Badge>
                    </TableCell>
                    <TableCell className="max-w-[220px] truncate" title={s.recipients.join(', ')}>
                      {s.recipients.join(', ')}
                    </TableCell>
                    <TableCell title={s.lastRunAt ? formatDateTime(s.lastRunAt) : undefined}>{s.lastRunAt ? timeAgo(s.lastRunAt) : 'Never'}</TableCell>
                    <TableCell>{formatDateTime(s.nextRunAt)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {can('reports:write') && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Send ${s.name} now`}
                              disabled={runNow.isPending}
                              onClick={() =>
                                runNow.mutate(s.id, {
                                  onSuccess: (r) => toast.success(`Sent ${r.fileName} to ${r.emailsQueued} recipient${r.emailsQueued === 1 ? '' : 's'}`),
                                  onError: (e) => toast.error(getErrorMessage(e)),
                                })
                              }
                            >
                              <Send /> Send now
                            </Button>
                            <Button size="sm" variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => openForm(s)}>
                              <Pencil />
                            </Button>
                          </>
                        )}
                        {can('reports:delete') && (
                          <Button size="sm" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s)}>
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}
      {formOpen && <ScheduleFormDialog key={editing?.id ?? 'new'} open={formOpen} schedule={editing} onClose={() => setFormOpen(false)} />}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete schedule?"
        description={deleting ? `"${deleting.name}" will no longer be emailed.` : undefined}
        confirmLabel="Delete"
        destructive
        loading={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Schedule deleted');
              setDeleting(null);
            },
            onError: (e) => toast.error(getErrorMessage(e)),
          })
        }
      />
    </ReportSection>
  );
}
