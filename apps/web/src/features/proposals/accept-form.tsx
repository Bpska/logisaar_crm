import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/common/form-field';

export const acceptSchema = z.object({
  name: z.string().trim().min(2, 'Type your full name').max(120),
  email: z.string().trim().email('Enter a valid email'),
  agree: z.literal(true, { errorMap: () => ({ message: 'Please confirm to accept' }) }),
});
export type AcceptValues = z.infer<typeof acceptSchema>;

/**
 * Typed-name e-signature: the signer types their full name + email and confirms.
 * The server records the timestamp and IP.
 */
export function AcceptForm({ total, onSubmit, submitting }: { total: string; onSubmit: (v: { name: string; email: string }) => void | Promise<unknown>; submitting?: boolean }) {
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<AcceptValues>({ resolver: zodResolver(acceptSchema), defaultValues: { name: '', email: '', agree: false as unknown as true } });
  const name = watch('name');
  return (
    <form onSubmit={handleSubmit((v) => onSubmit({ name: v.name.trim(), email: v.email.trim() }))} className="space-y-3" aria-label="Accept proposal" noValidate>
      <FormField label="Full name (your e-signature)" htmlFor="accept-name" error={errors.name?.message}>
        <Input id="accept-name" autoComplete="name" {...register('name')} />
      </FormField>
      <FormField label="Email" htmlFor="accept-email" error={errors.email?.message}>
        <Input id="accept-email" type="email" autoComplete="email" {...register('email')} />
      </FormField>
      {name?.trim().length >= 2 && (
        <p className="rounded-md border border-dashed px-3 py-2 font-serif text-xl italic" aria-label="Signature preview">
          {name}
        </p>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" {...register('agree')} />
        <span>I accept this proposal ({total}) and agree that typing my name above acts as my electronic signature.</span>
      </label>
      {errors.agree && (
        <p role="alert" className="text-xs text-destructive">
          {errors.agree.message}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? 'Accepting...' : 'Accept proposal'}
      </Button>
    </form>
  );
}
