import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/common/form-field';
import { getErrorMessage } from '@/lib/api';
import { formatINR, toNumber } from '@/lib/format';
import type { Invoice } from '@/types';
import { useCreateCreditNote } from './api';

export function makeCreditNoteSchema(maxAmount: number) {
  return z.object({
    amount: z.coerce.number({ invalid_type_error: 'Enter an amount' }).positive('Amount must be greater than 0').max(maxAmount, 'Cannot exceed the balance due'),
    reason: z.string().trim().min(1, 'Reason is required').max(2000),
  });
}

export function CreditNoteDialog({ invoice, open, onOpenChange }: { invoice: Invoice; open: boolean; onOpenChange: (o: boolean) => void }) {
  const balance = toNumber(invoice.balanceDue);
  const create = useCreateCreditNote(invoice.id);
  const schema = makeCreditNoteSchema(balance);
  type Values = z.infer<typeof schema>;
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) as never });

  useEffect(() => {
    if (open) reset({ amount: undefined as unknown as number, reason: '' });
  }, [open, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await create.mutateAsync({ amount: v.amount, reason: v.reason });
      toast.success('Credit note issued');
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Issue credit note</DialogTitle>
          <DialogDescription>
            {invoice.invoiceNumber} - balance due {formatINR(invoice.balanceDue)}. Reduces the balance due, like a payment.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField label="Amount (INR)" htmlFor="cn-amount" error={errors.amount?.message}>
            <Input id="cn-amount" type="number" step="0.01" {...register('amount')} />
          </FormField>
          <FormField label="Reason" htmlFor="cn-reason" error={errors.reason?.message}>
            <Textarea id="cn-reason" rows={3} {...register('reason')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              Issue credit note
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
