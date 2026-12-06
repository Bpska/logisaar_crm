import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { PROJECT_STATUSES } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FormField } from '@/components/common/form-field';
import { useClients } from '@/features/clients/api';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import { useSaveProject, useServices } from './api';

const schema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(160),
  clientId: z.string().min(1, 'Choose a client'),
  serviceId: z.string().optional(),
  status: z.enum(PROJECT_STATUSES),
  dueDate: z.string().optional(),
  budget: z.coerce.number().min(0).optional(),
});
type Values = z.infer<typeof schema>;

export function ProjectFormDialog({ open, onOpenChange, defaultClientId }: { open: boolean; onOpenChange: (o: boolean) => void; defaultClientId?: string }) {
  const save = useSaveProject();
  const clients = useClients({ pageSize: 100, sort: 'name' });
  const services = useServices();
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) as never, defaultValues: { name: '', clientId: defaultClientId ?? '', status: 'planning' } });

  useEffect(() => {
    if (open) reset({ name: '', clientId: defaultClientId ?? '', serviceId: undefined, status: 'planning', dueDate: '', budget: undefined });
  }, [open, defaultClientId, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await save.mutateAsync({
        name: v.name,
        clientId: v.clientId,
        serviceId: v.serviceId || null,
        status: v.status,
        dueDate: v.dueDate ? new Date(v.dueDate).toISOString() : null,
        budget: v.budget ?? null,
      });
      toast.success('Project created');
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>Create a delivery project for a client.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="Project name" htmlFor="proj-name" error={errors.name?.message}>
            <Input id="proj-name" {...register('name')} />
          </FormField>
          <FormField label="Client" error={errors.clientId?.message}>
            <Controller
              control={control}
              name="clientId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger aria-label="Client">
                    <SelectValue placeholder="Select client" />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.data?.data.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Service">
              <Controller
                control={control}
                name="serviceId"
                render={({ field }) => (
                  <Select value={field.value ?? ''} onValueChange={field.onChange}>
                    <SelectTrigger aria-label="Service">
                      <SelectValue placeholder="Select service" />
                    </SelectTrigger>
                    <SelectContent>
                      {services.data?.data.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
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
                      {PROJECT_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {humanize(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label="Due date" htmlFor="proj-due">
              <Input id="proj-due" type="date" {...register('dueDate')} />
            </FormField>
            <FormField label="Budget (INR)" htmlFor="proj-budget" error={errors.budget?.message}>
              <Input id="proj-budget" type="number" min={0} step="0.01" {...register('budget')} />
            </FormField>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Create project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
