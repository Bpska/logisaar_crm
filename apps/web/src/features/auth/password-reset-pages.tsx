import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/common/form-field';
import { Brand } from '@/components/layout/brand';
import { getErrorMessage } from '@/lib/api';
import { useForgotPassword, useResetPassword } from './api';

function AuthCard({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <Brand />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        {children}
        <p className="text-center text-sm">
          <Link to="/login" className="text-muted-foreground hover:text-foreground hover:underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

const forgotSchema = z.object({ email: z.string().min(1, 'Email is required').email('Enter a valid email address') });

export function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const [sent, setSent] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  return (
    <AuthCard title="Forgot password" description="We'll email you a link to choose a new password.">
      {sent ? (
        <div role="status" className="rounded-md border bg-muted/40 px-3 py-3 text-sm">
          {sent}
        </div>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(async (v) => {
            try {
              const res = await forgot.mutateAsync(v);
              setSent(res.message);
            } catch (e) {
              toast.error(getErrorMessage(e));
            }
          })}
        >
          <FormField label="Email" htmlFor="forgot-email" error={formState.errors.email?.message}>
            <Input id="forgot-email" type="email" autoComplete="email" {...register('email')} />
          </FormField>
          <Button type="submit" className="w-full" disabled={forgot.isPending}>
            {forgot.isPending && <Loader2 className="animate-spin" />}
            Send reset link
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

export const resetSchema = z
  .object({
    newPassword: z.string().min(8, 'At least 8 characters').regex(/[A-Za-z]/, 'Include a letter').regex(/\d/, 'Include a digit'),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { message: 'Passwords do not match', path: ['confirm'] });

export function ResetPasswordPage() {
  const [sp] = useSearchParams();
  const token = sp.get('token') ?? '';
  const navigate = useNavigate();
  const reset = useResetPassword();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { newPassword: '', confirm: '' } });
  return (
    <AuthCard title="Choose a new password" description="Signing in again will be required on all your devices.">
      {!token ? (
        <p role="alert" className="text-sm text-destructive">
          This reset link is missing its token. Request a new one.
        </p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={handleSubmit(async (v) => {
            setError(null);
            try {
              const res = await reset.mutateAsync({ token, newPassword: v.newPassword });
              toast.success(res.message);
              navigate('/login', { replace: true });
            } catch (e) {
              setError(getErrorMessage(e));
            }
          })}
        >
          {error && (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          )}
          <FormField label="New password" htmlFor="new-password" error={formState.errors.newPassword?.message}>
            <Input id="new-password" type="password" autoComplete="new-password" {...register('newPassword')} />
          </FormField>
          <FormField label="Confirm password" htmlFor="confirm-password" error={formState.errors.confirm?.message}>
            <Input id="confirm-password" type="password" autoComplete="new-password" {...register('confirm')} />
          </FormField>
          <Button type="submit" className="w-full" disabled={reset.isPending}>
            {reset.isPending && <Loader2 className="animate-spin" />}
            Update password
          </Button>
        </form>
      )}
    </AuthCard>
  );
}
