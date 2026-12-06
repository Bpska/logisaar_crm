import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/common/form-field';

/** Pure: a 6-digit TOTP or a 10-character backup code (separators ignored). */
export function isValidTwoFactorCode(code: string): boolean {
  const c = code.replace(/[\s-]/g, '');
  return /^\d{6}$/.test(c) || /^[a-z0-9]{10}$/i.test(c);
}

interface Props {
  onSubmit: (code: string) => void | Promise<void>;
  pending?: boolean;
  error?: string | null;
  submitLabel?: string;
  onCancel?: () => void;
  /** Allow backup codes (login / disable), or TOTP only (enable). */
  allowBackupCode?: boolean;
}

/** Code entry used by the login 2FA step and the Security settings (enable / disable). */
export function TwoFactorForm({ onSubmit, pending, error, submitLabel = 'Verify', onCancel, allowBackupCode = true }: Props) {
  const [code, setCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const shown = localError ?? error ?? null;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const trimmed = code.trim();
        const ok = allowBackupCode ? isValidTwoFactorCode(trimmed) : /^\d{6}$/.test(trimmed.replace(/\s/g, ''));
        if (!ok) {
          setLocalError(allowBackupCode ? 'Enter the 6-digit code or a backup code' : 'Enter the 6-digit code from your app');
          return;
        }
        setLocalError(null);
        await onSubmit(trimmed);
      }}
    >
      {shown && (
        <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {shown}
        </div>
      )}
      <FormField label="Authentication code" htmlFor="two-factor-code" hint={allowBackupCode ? 'From your authenticator app, or one of your backup codes.' : undefined}>
        <Input
          id="two-factor-code"
          inputMode={allowBackupCode ? 'text' : 'numeric'}
          autoComplete="one-time-code"
          autoFocus
          placeholder="123456"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          maxLength={14}
        />
      </FormField>
      <div className="flex gap-2">
        {onCancel && (
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            Back
          </Button>
        )}
        <Button type="submit" className="flex-1" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
