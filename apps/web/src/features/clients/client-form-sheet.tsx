import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { CLIENT_STATUSES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { FormField } from '@/components/common/form-field';
import { UserSelect } from '@/components/common/user-select';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import type { Client } from '@/types';
import { useSaveClient } from './api';

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')),
  phone: z.string().trim().optional().or(z.literal('')),
  industry: z.string().trim().optional().or(z.literal('')),
  status: z.enum(CLIENT_STATUSES),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Invalid GSTIN')
    .or(z.literal('')),
  accountManagerId: z.string().nullable().optional(),
});
type Values = z.infer<typeof schema>;

export function ClientFormSheet({ open, onOpenChange, client }: { open: boolean; onOpenChange: (o: boolean) => void; client?: Client | null }) {
  const save = useSaveClient(client?.id);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: '', email: '', phone: '', industry: '', status: 'onboarding', gstin: '', accountManagerId: null } });

  useEffect(() => {
    if (open)
      reset({
        name: client?.name ?? '',
        email: client?.email ?? '',
        phone: client?.phone ?? '',
        industry: client?.industry ?? '',
        status: client?.status ?? 'onboarding',
        gstin: client?.gstin ?? '',
        accountManagerId: client?.accountManagerId ?? null,
      });
  }, [open, client, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        name: v.name,
        email: v.email || null,
        phone: v.phone || null,
        industry: v.industry || null,
        status: v.status,
        gstin: v.gstin || null,
        accountManagerId: v.accountManagerId ?? null,
      });
      toast.success(client ? 'Client updated' : 'Client created');
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{client ? 'Edit client' : 'New client'}</SheetTitle>
          <SheetDescription>Client records power onboarding, projects and invoicing.</SheetDescription>
        </SheetHeader>
        <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
          <FormField label="Name" htmlFor="client-name" error={errors.name?.message}>
            <Input id="client-name" {...register('name')} />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Email" htmlFor="client-email" error={errors.email?.message}>
              <Input id="client-email" type="email" {...register('email')} />
            </FormField>
            <FormField label="Phone" htmlFor="client-phone">
              <Input id="client-phone" {...register('phone')} />
            </FormField>
            <FormField label="Industry" htmlFor="client-industry">
              <Input id="client-industry" {...register('industry')} />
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
                      {CLIENT_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {humanize(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          </div>
          <FormField label="GSTIN" htmlFor="client-gstin" error={errors.gstin?.message} hint="Optional. Used for GST invoices.">
            <Input id="client-gstin" className="uppercase" {...register('gstin')} />
          </FormField>
          <FormField label="Account manager">
            <Controller control={control} name="accountManagerId" render={({ field }) => <UserSelect value={field.value} onChange={field.onChange} />} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {client ? 'Save changes' : 'Create client'}
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
