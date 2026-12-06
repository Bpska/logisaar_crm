import { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FormField } from '@/components/common/form-field';
import { getErrorMessage } from '@/lib/api';
import { formatINR, humanize, toNumber } from '@/lib/format';
import type { Invoice } from '@/types';
import { useRecordPayment } from './api';

const METHODS = ['bank_transfer', 'upi', 'card', 'cheque', 'cash', 'other'];

export function makePaymentSchema(maxAmount: number) {
  return z.object({
    amount: z.coerce.number({ invalid_type_error: 'Enter an amount' }).positive('Amount must be greater than 0').max(maxAmount, `Cannot exceed balance due`),
    tdsAmount: z.coerce.number().min(0, 'Cannot be negative').optional(),
    method: z.string().min(1),
    reference: z.string().max(120).optional(),
    paidAt: z.string().min(1, 'Date is required'),
  });
}

export function RecordPaymentDialog({ invoice, open, onOpenChange }: { invoice: Invoice; open: boolean; onOpenChange: (o: boolean) => void }) {
  const balance = toNumber(invoice.balanceDue);
  const record = useRecordPayment(invoice.id);
  const schema = makePaymentSchema(balance);
  type Values = z.infer<typeof schema>;
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema) as never });

  useEffect(() => {
    if (open) reset({ amount: balance, tdsAmount: 0, method: 'bank_transfer', reference: '', paidAt: format(new Date(), 'yyyy-MM-dd') });
  }, [open, balance, reset]);

  const onSubmit = handleSubmit(async (v) => {
    try {
      await record.mutateAsync({
        amount: v.amount,
        tdsAmount: v.tdsAmount || undefined,
        method: v.method,
        reference: v.reference || undefined,
        paidAt: new Date(v.paidAt).toISOString(),
      });
      toast.success('Payment recorded');
      onOpenChange(false);
    } catch (e) {
      toast.error(getErrorMessage(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription>
            {invoice.invoiceNumber} - balance due {formatINR(invoice.balanceDue)}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Amount (INR)" htmlFor="pay-amount" error={errors.amount?.message}>
              <Input id="pay-amount" type="number" step="0.01" {...register('amount')} />
            </FormField>
            <FormField label="TDS deducted (INR)" htmlFor="pay-tds" error={errors.tdsAmount?.message}>
              <Input id="pay-tds" type="number" step="0.01" {...register('tdsAmount')} />
            </FormField>
            <FormField label="Method">
              <Controller
                control={control}
                name="method"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger aria-label="Payment method">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {METHODS.map((m) => (
                        <SelectItem key={m} value={m}>
                          {humanize(m)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label="Date" htmlFor="pay-date" error={errors.paidAt?.message}>
              <Input id="pay-date" type="date" {...register('paidAt')} />
            </FormField>
          </div>
          <FormField label="Reference / UTR" htmlFor="pay-ref">
            <Input id="pay-ref" {...register('reference')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={record.isPending}>
              Record payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
