import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { LEAD_SOURCES, LEAD_STATUSES, SERVICE_TYPES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/common/form-field';
import { UserSelect } from '@/components/common/user-select';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import type { Lead } from '@/types';
import { useSaveLead } from './api';

export const leadSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  companyName: z.string().trim().max(160).optional().or(z.literal('')),
  source: z.enum(LEAD_SOURCES),
  serviceInterest: z.array(z.enum(SERVICE_TYPES)),
  status: z.enum(LEAD_STATUSES),
  score: z.coerce.number().int().min(0, 'Min 0').max(100, 'Max 100'),
  ownerId: z.string().nullable().optional(),
  notes: z.string().max(4000).optional().or(z.literal('')),
});
export type LeadFormValues = z.infer<typeof leadSchema>;

const empty: LeadFormValues = {
  name: '',
  email: '',
  phone: '',
  companyName: '',
  source: 'website',
  serviceInterest: [],
  status: 'new',
  score: 0,
  ownerId: null,
  notes: '',
};

const fromLead = (l: Lead): LeadFormValues => ({
  name: l.name,
  email: l.email ?? '',
  phone: l.phone ?? '',
  companyName: l.companyName ?? '',
  source: l.source,
  serviceInterest: l.serviceInterest ?? [],
  status: l.status,
  score: l.score ?? 0,
  ownerId: l.ownerId ?? null,
  notes: l.notes ?? '',
});

export function LeadFormSheet({ open, onOpenChange, lead }: { open: boolean; onOpenChange: (o: boolean) => void; lead?: Lead | null }) {
  const qc = useQueryClient();
  const save = useSaveLead(lead?.id);
  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<LeadFormValues>({ resolver: zodResolver(leadSchema) as never, defaultValues: empty });

  const currentStatus = watch('status');

  useEffect(() => {
    if (open) reset(lead ? fromLead(lead) : empty);
  }, [open, lead, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        ...v,
        email: v.email || null,
        phone: v.phone || null,
        companyName: v.companyName || null,
        notes: v.notes || null,
        ownerId: v.ownerId ?? null,
      });
      if (v.status === 'won') {
        qc.invalidateQueries({ queryKey: ['clients'] });
        qc.invalidateQueries({ queryKey: ['projects'] });
        toast.success('🎉 Lead confirmed as Won and added to Client section!');
      } else {
        toast.success(lead ? 'Lead updated' : 'Lead created');
      }
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>{lead ? 'Edit lead' : 'New lead'}</SheetTitle>
          <SheetDescription>{lead ? 'Update lead details.' : 'Capture a new prospect.'}</SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <FormField label="Name" htmlFor="lead-name" error={errors.name?.message}>
            <Input id="lead-name" {...register('name')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Email" htmlFor="lead-email" error={errors.email?.message}>
              <Input id="lead-email" type="email" {...register('email')} />
            </FormField>
            <FormField label="Phone" htmlFor="lead-phone" error={errors.phone?.message}>
              <Input id="lead-phone" {...register('phone')} />
            </FormField>
          </div>
          <FormField label="Company" htmlFor="lead-company" error={errors.companyName?.message}>
            <Input id="lead-company" {...register('companyName')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Source">
              <Controller
                control={control}
                name="source"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger aria-label="Source">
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
                )}
              />
            </FormField>
            <FormField label="Status">
              <Controller
                control={control}
                name="status"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger aria-label="Status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {LEAD_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {humanize(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              {currentStatus === 'won' && (
                <p className="mt-1 text-xs text-primary font-medium">
                  ✨ Marking as Won automatically creates the Client & schedules delivery work!
                </p>
              )}
            </FormField>
            <FormField label="Owner">
              <Controller control={control} name="ownerId" render={({ field }) => <UserSelect value={field.value} onChange={field.onChange} />} />
            </FormField>
            <FormField label="Score (0-100)" htmlFor="lead-score" error={errors.score?.message}>
              <Input id="lead-score" type="number" min={0} max={100} {...register('score')} />
            </FormField>
          </div>
          <div className="space-y-2">
            <Label>Service interest</Label>
            <Controller
              control={control}
              name="serviceInterest"
              render={({ field }) => (
                <div className="grid grid-cols-2 gap-2">
                  {SERVICE_TYPES.map((s) => (
                    <label key={s} className="flex cursor-pointer items-center gap-2 text-sm">
                      <Checkbox
                        checked={field.value.includes(s)}
                        onCheckedChange={(c) => field.onChange(c ? [...field.value, s] : field.value.filter((x) => x !== s))}
                      />
                      {humanize(s)}
                    </label>
                  ))}
                </div>
              )}
            />
          </div>
          <FormField label="Notes" htmlFor="lead-notes" error={errors.notes?.message}>
            <Textarea id="lead-notes" rows={4} {...register('notes')} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {lead ? 'Save changes' : 'Create lead'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
