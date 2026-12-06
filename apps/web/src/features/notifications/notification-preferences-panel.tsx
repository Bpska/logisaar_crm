import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { NOTIFICATION_CHANNELS, NOTIFICATION_TYPES, type DigestFrequency, type NotificationChannel, type NotificationPreferenceDto, type NotificationTypeKey } from '@logisaar/shared-types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/empty-state';
import { getErrorMessage } from '@/lib/api';
import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useNotificationPreferences, useUpdateNotificationPreferences } from './api';
import {
  addOverride,
  CHANNEL_FREQUENCIES,
  CHANNEL_LABELS,
  describeRow,
  FREQUENCY_LABELS,
  removeOverride,
  setChannel,
  setOverride,
  toFormState,
  toPayload,
  validatePreferences,
  type PreferencesFormState,
} from './preferences-model';

const selectClass =
  'h-9 rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

/** Data-bound wrapper: loads the caller's preferences and saves via PUT /notifications/preferences. */
export function NotificationPreferencesPanel() {
  const { data, isLoading, error, refetch } = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const initial = useMemo(() => toFormState(data), [data]);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (isLoading || !data) return <Skeleton className="h-72 max-w-3xl" />;
  return (
    <NotificationPreferencesForm
      initial={initial}
      saving={update.isPending}
      onSave={(payload) =>
        update.mutate(payload, {
          onSuccess: () => toast.success('Notification preferences saved'),
          onError: (e) => toast.error(getErrorMessage(e)),
        })
      }
    />
  );
}

/** Presentational form (unit-tested): per-channel toggle + frequency, plus per-type overrides. */
export function NotificationPreferencesForm({
  initial,
  saving,
  onSave,
}: {
  initial: PreferencesFormState;
  saving?: boolean;
  onSave: (payload: NotificationPreferenceDto[]) => void;
}) {
  const [state, setState] = useState(initial);
  useEffect(() => setState(initial), [initial]);
  const errors = useMemo(() => validatePreferences(state), [state]);
  const invalid = Object.keys(errors).length > 0;

  return (
    <form
      className="max-w-3xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) onSave(toPayload(state));
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Delivery channels</CardTitle>
          <CardDescription>Every notification is always listed in the bell. Choose where else it reaches you and how often.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {state.channels.map((c) => {
            const id = `pref-${c.channel}`;
            return (
              <div key={c.channel} className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Checkbox id={id} checked={c.enabled} onCheckedChange={(v) => setState((s) => setChannel(s, c.channel, { enabled: v === true }))} aria-label={`${CHANNEL_LABELS[c.channel]} notifications`} />
                <div className="min-w-0 flex-1">
                  <label htmlFor={id} className="text-sm font-medium">
                    {CHANNEL_LABELS[c.channel]}
                  </label>
                  <p className="text-xs text-muted-foreground">{describeRow(c)}</p>
                </div>
                <select
                  className={selectClass}
                  aria-label={`${CHANNEL_LABELS[c.channel]} frequency`}
                  value={c.digestFrequency}
                  disabled={!c.enabled || CHANNEL_FREQUENCIES[c.channel].length < 2}
                  onChange={(e) => setState((s) => setChannel(s, c.channel, { digestFrequency: e.target.value as DigestFrequency }))}
                >
                  {CHANNEL_FREQUENCIES[c.channel].map((f) => (
                    <option key={f} value={f}>
                      {FREQUENCY_LABELS[f]}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle>Per-type rules</CardTitle>
            <CardDescription>Override a channel for one kind of notification, e.g. email invoice payments immediately but everything else daily.</CardDescription>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setState((s) => addOverride(s))}>
            <Plus /> Add rule
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.overrides.length === 0 && <p className="text-sm text-muted-foreground">No per-type rules. Channel settings above apply to everything.</p>}
          {state.overrides.map((o, i) => (
            <div key={i} className="space-y-1" data-testid={`override-${i}`}>
              <div className="flex flex-wrap items-center gap-2">
                <select className={cn(selectClass, 'min-w-44')} aria-label="Notification type" value={o.notificationType} onChange={(e) => setState((s) => setOverride(s, i, { notificationType: e.target.value as NotificationTypeKey }))}>
                  {NOTIFICATION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {humanize(t)}
                    </option>
                  ))}
                </select>
                <select className={selectClass} aria-label="Rule channel" value={o.channel} onChange={(e) => setState((s) => setOverride(s, i, { channel: e.target.value as NotificationChannel }))}>
                  {NOTIFICATION_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {CHANNEL_LABELS[ch]}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-sm">
                  <Checkbox checked={o.enabled} onCheckedChange={(v) => setState((s) => setOverride(s, i, { enabled: v === true }))} aria-label="Rule enabled" />
                  On
                </label>
                <select className={selectClass} aria-label="Rule frequency" value={o.digestFrequency} disabled={!o.enabled} onChange={(e) => setState((s) => setOverride(s, i, { digestFrequency: e.target.value as DigestFrequency }))}>
                  {CHANNEL_FREQUENCIES[o.channel].map((f) => (
                    <option key={f} value={f}>
                      {FREQUENCY_LABELS[f]}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="ghost" size="icon" aria-label="Remove rule" onClick={() => setState((s) => removeOverride(s, i))}>
                  <Trash2 />
                </Button>
              </div>
              {errors[`override-${i}`] && <p className="text-xs text-destructive">{errors[`override-${i}`]}</p>}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving || invalid}>
          {saving ? 'Saving...' : 'Save preferences'}
        </Button>
      </div>
    </form>
  );
}
