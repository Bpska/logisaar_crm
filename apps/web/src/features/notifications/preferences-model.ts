/**
 * Pure form model for the notification preferences panel (unit-tested in preferences-model.test.ts).
 * Mirrors the API rules: a per-type override beats the channel-wide row; only email supports
 * daily/weekly digests (in-app, WhatsApp and push are immediate-or-off).
 */
import {
  NOTIFICATION_CHANNELS,
  type DigestFrequency,
  type NotificationChannel,
  type NotificationPreferenceDto,
  type NotificationPreferencesResponse,
  type NotificationTypeKey,
} from '@logisaar/shared-types';

export const CHANNEL_LABELS: Record<NotificationChannel, string> = { in_app: 'In-app', email: 'Email', whatsapp: 'WhatsApp', push: 'Push' };

export const FREQUENCY_LABELS: Record<DigestFrequency, string> = { immediate: 'Immediately', daily: 'Daily digest', weekly: 'Weekly digest', off: 'Off' };

/** Frequencies offered per channel. */
export const CHANNEL_FREQUENCIES: Record<NotificationChannel, readonly DigestFrequency[]> = {
  in_app: ['immediate'],
  email: ['immediate', 'daily', 'weekly'],
  whatsapp: ['immediate'],
  push: ['immediate'],
};

export interface PreferenceRow {
  channel: NotificationChannel;
  enabled: boolean;
  digestFrequency: DigestFrequency;
}

export interface OverrideRow extends PreferenceRow {
  notificationType: NotificationTypeKey;
}

export interface PreferencesFormState {
  channels: PreferenceRow[];
  overrides: OverrideRow[];
}

/** A frequency the channel supports; an unsupported/'off' one falls back to the channel's first. */
export function normalizeFrequency(channel: NotificationChannel, f: DigestFrequency): DigestFrequency {
  return CHANNEL_FREQUENCIES[channel].includes(f) ? f : CHANNEL_FREQUENCIES[channel][0]!;
}

export function toFormState(res: NotificationPreferencesResponse | undefined): PreferencesFormState {
  const byChannel = new Map((res?.channels ?? []).map((c) => [c.channel, c]));
  return {
    channels: NOTIFICATION_CHANNELS.map((channel) => {
      const c = byChannel.get(channel);
      const enabled = c ? c.enabled && c.digestFrequency !== 'off' : channel === 'in_app';
      return { channel, enabled, digestFrequency: normalizeFrequency(channel, c?.digestFrequency ?? 'immediate') };
    }),
    overrides: (res?.overrides ?? [])
      .filter((o): o is NotificationPreferenceDto & { notificationType: NotificationTypeKey } => o.notificationType !== 'all')
      .map((o) => ({
        channel: o.channel,
        notificationType: o.notificationType,
        enabled: o.enabled && o.digestFrequency !== 'off',
        digestFrequency: normalizeFrequency(o.channel, o.digestFrequency),
      })),
  };
}

const row = (r: PreferenceRow, notificationType: NotificationPreferenceDto['notificationType']): NotificationPreferenceDto => ({
  channel: r.channel,
  notificationType,
  enabled: r.enabled,
  // A disabled row is stored as 'off' so the server never dispatches it.
  digestFrequency: r.enabled ? normalizeFrequency(r.channel, r.digestFrequency) : 'off',
});

/** PUT /notifications/preferences body: every channel-wide row explicitly, then the overrides. */
export function toPayload(state: PreferencesFormState): NotificationPreferenceDto[] {
  return [...state.channels.map((c) => row(c, 'all')), ...state.overrides.map((o) => row(o, o.notificationType))];
}

/** Returns error messages keyed by `override-<index>`; empty = valid. */
export function validatePreferences(state: PreferencesFormState): Record<string, string> {
  const errors: Record<string, string> = {};
  const seen = new Set<string>();
  state.overrides.forEach((o, i) => {
    const key = `${o.channel}:${o.notificationType}`;
    if (seen.has(key)) errors[`override-${i}`] = 'Duplicate rule for this channel and type';
    seen.add(key);
    if (!CHANNEL_FREQUENCIES[o.channel].includes(o.digestFrequency)) errors[`override-${i}`] = `${CHANNEL_LABELS[o.channel]} does not support ${FREQUENCY_LABELS[o.digestFrequency].toLowerCase()}`;
  });
  return errors;
}

/** One-line explanation of what a row means for delivery. */
export function describeRow(r: PreferenceRow): string {
  if (!r.enabled) return r.channel === 'in_app' ? 'Still listed in the bell, but no live pop-ups' : 'Not sent';
  if (r.channel === 'in_app') return 'Live pop-up and bell badge';
  if (r.digestFrequency === 'daily') return 'Unread items batched into one email a day';
  if (r.digestFrequency === 'weekly') return 'Unread items batched into one email a week';
  return r.channel === 'email' ? 'One email per notification' : `Sent as it happens (${CHANNEL_LABELS[r.channel]} delivery coming soon)`;
}

export function setChannel(state: PreferencesFormState, channel: NotificationChannel, patch: Partial<PreferenceRow>): PreferencesFormState {
  return { ...state, channels: state.channels.map((c) => (c.channel === channel ? { ...c, ...patch } : c)) };
}

export function setOverride(state: PreferencesFormState, index: number, patch: Partial<OverrideRow>): PreferencesFormState {
  return {
    ...state,
    overrides: state.overrides.map((o, i) => {
      if (i !== index) return o;
      const next = { ...o, ...patch };
      return { ...next, digestFrequency: normalizeFrequency(next.channel, next.digestFrequency) };
    }),
  };
}

export function addOverride(state: PreferencesFormState, notificationType: NotificationTypeKey = 'task_assigned'): PreferencesFormState {
  return { ...state, overrides: [...state.overrides, { channel: 'email', notificationType, enabled: true, digestFrequency: 'immediate' }] };
}

export function removeOverride(state: PreferencesFormState, index: number): PreferencesFormState {
  return { ...state, overrides: state.overrides.filter((_, i) => i !== index) };
}
