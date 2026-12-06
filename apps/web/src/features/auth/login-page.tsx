import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/common/form-field';
import { Brand } from '@/components/layout/brand';
import { getErrorMessage } from '@/lib/api';
import { isPortalUser, useAuthStore } from '@/stores/auth';
import { isTwoFactorChallenge, useLogin, useVerifyTwoFactor } from './api';
import { TwoFactorForm } from './two-factor-form';

export const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required').min(8, 'Password must be at least 8 characters'),
});
export type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const login = useLogin();
  const verify = useVerifyTwoFactor();
  const [serverError, setServerError] = useState<string | null>(null);
  const [tempToken, setTempToken] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const token = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const from = (location.state as { from?: string } | null)?.from;

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } });

  const fillAdmin = () => {
    setValue('email', 'admin@logisaar.in', { shouldValidate: true });
    setValue('password', 'Admin@123', { shouldValidate: true });
    setServerError(null);
  };

  if (token && user) return <Navigate to={isPortalUser(user) ? '/portal' : (from ?? '/')} replace />;

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const res = await login.mutateAsync(values);
      if (isTwoFactorChallenge(res)) {
        setTempToken(res.tempToken);
        return;
      }
      navigate(isPortalUser(res.user) ? '/portal' : (from ?? '/'), { replace: true });
    } catch (e) {
      setServerError(getErrorMessage(e, 'Unable to sign in'));
    }
  });

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 p-10 text-white lg:flex border-r border-emerald-950">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-sm font-bold">L</div>
          <span className="text-lg font-semibold tracking-tight">Logi<span className="text-emerald-400 font-bold">Saar</span> CRM</span>
        </div>
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 text-xs font-medium text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            AI-Native Operations Platform
          </div>
          <h2 className="text-3xl font-semibold leading-tight">From first lead to long-term retainer, in one place.</h2>
          <p className="max-w-md text-slate-300">Leads, onboarding, delivery, billing and client communication for AI, web, software and marketing projects.</p>
        </div>
        <p className="text-sm text-slate-400">Logisaar Technologies, Bhubaneswar</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="lg:hidden">
            <Brand />
          </div>
          {tempToken ? (
            <>
              <div>
                <h1 className="text-2xl font-semibold tracking-tight">Two-factor authentication</h1>
                <p className="mt-1 text-sm text-muted-foreground">Enter the code from your authenticator app to finish signing in.</p>
              </div>
              <TwoFactorForm
                pending={verify.isPending}
                error={codeError}
                onCancel={() => {
                  setTempToken(null);
                  setCodeError(null);
                }}
                onSubmit={async (code) => {
                  setCodeError(null);
                  try {
                    const res = await verify.mutateAsync({ tempToken, code });
                    navigate(isPortalUser(res.user) ? '/portal' : (from ?? '/'), { replace: true });
                  } catch (e) {
                    setCodeError(getErrorMessage(e, 'Invalid code'));
                  }
                }}
              />
            </>
          ) : (
          <>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-sm text-muted-foreground">Sign in to your account to continue.</p>
          </div>
          <div className="flex items-center justify-between rounded-lg border bg-muted/40 p-3 text-xs">
            <div>
              <p className="font-semibold text-foreground">Logisaar Admin</p>
              <p className="text-muted-foreground">admin@logisaar.in &bull; Admin@123</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={fillAdmin} className="h-7 text-xs">
              Auto-fill
            </Button>
          </div>
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            {serverError && (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {serverError}
              </div>
            )}
            <FormField label="Email" htmlFor="email" error={errors.email?.message}>
              <Input id="email" type="email" autoComplete="email" placeholder="you@logisaar.in" {...register('email')} />
            </FormField>
            <FormField label="Password" htmlFor="password" error={errors.password?.message}>
              <Input id="password" type="password" autoComplete="current-password" {...register('password')} />
            </FormField>
            <Button type="submit" className="w-full" disabled={login.isPending}>
              {login.isPending && <Loader2 className="animate-spin" />}
              Sign in
            </Button>
            <p className="text-center text-sm">
              <Link to="/forgot-password" className="text-muted-foreground hover:text-foreground hover:underline">
                Forgot password?
              </Link>
            </p>
          </form>
          </>
          )}
        </div>
      </div>
    </div>
  );
}
