/**
 * Pure notification-preference logic (no Nest / Prisma runtime), unit-tested in
 * notification-preferences.spec.ts.
 *
 * Resolution: a type-specific row overrides the user's channel-wide ('all') row, which overrides
 * the channel default. Defaults keep pre-preference behaviour: in-app on, every other channel off.
 */
import type { DigestFrequency, NotificationChannel, NotificationPreferenceDto } from '@logisaar/shared-types';
import { NOTIFICATION_CHANNELS } from '@logisaar/shared-types';

export interface PreferenceLike {
  channel: NotificationChannel;
  notificationType: string;
  enabled: boolean;
  digestFrequency: DigestFrequency;
}

export type DigestCadence = Extract<DigestFrequency, 'daily' | 'weekly'>;
export const DIGEST_CADENCES: readonly DigestCadence[] = ['daily', 'weekly'];

const HOUR_MS = 60 * 60 * 1000;
export const DIGEST_PERIOD_MS: Record<DigestCadence, number> = { daily: 24 * HOUR_MS, weekly: 7 * 24 * HOUR_MS };
/** The job ticks hourly; allow an hour of slack so a "daily" digest does not drift by an hour each day. */
const DIGEST_SLACK_MS = HOUR_MS;
export const MAX_DIGEST_ITEMS = 50;

export function defaultPreference(channel: NotificationChannel): PreferenceLike {
  return channel === 'in_app'
    ? { channel, notificationType: 'all', enabled: true, digestFrequency: 'immediate' }
    : { channel, notificationType: 'all', enabled: false, digestFrequency: 'off' };
}

/** Effective preference for one channel and notification type. */
export function resolvePreference(prefs: readonly PreferenceLike[], channel: NotificationChannel, type: string): PreferenceLike {
  return (
    prefs.find((p) => p.channel === channel && p.notificationType === type) ??
    prefs.find((p) => p.channel === channel && p.notificationType === 'all') ??
    defaultPreference(channel)
  );
}

export interface DeliveryPlan {
  /** Push over Socket.IO. The in-app row is ALWAYS stored regardless (the bell/inbox reads it). */
  realtime: boolean;
  /** External channels to dispatch right now. */
  immediate: NotificationChannel[];
  /** External channels that will pick this notification up in a digest. */
  digest: { channel: NotificationChannel; cadence: DigestCadence }[];
}

export function planDelivery(prefs: readonly PreferenceLike[], type: string): DeliveryPlan {
  const inApp = resolvePreference(prefs, 'in_app', type);
  const plan: DeliveryPlan = { realtime: inApp.enabled && inApp.digestFrequency !== 'off', immediate: [], digest: [] };
  for (const channel of NOTIFICATION_CHANNELS) {
    if (channel === 'in_app') continue;
    const p = resolvePreference(prefs, channel, type);
    if (!p.enabled || p.digestFrequency === 'off') continue;
    if (p.digestFrequency === 'immediate') plan.immediate.push(channel);
    else plan.digest.push({ channel, cadence: p.digestFrequency });
  }
  return plan;
}

/** Is a `cadence` digest due for a user whose last one went out at `lastDigestAt`? */
export function isDigestDue(lastDigestAt: Date | null, cadence: DigestCadence, now: Date): boolean {
  if (!lastDigestAt) return true;
  return now.getTime() - lastDigestAt.getTime() >= DIGEST_PERIOD_MS[cadence] - DIGEST_SLACK_MS;
}

export interface DigestCandidate {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  createdAt: Date;
  readAt: Date | null;
  digestedAt: Date | null;
}

/**
 * Batches a user's notifications for one email digest: unread, never digested, and whose effective
 * email preference is enabled with exactly this cadence. Oldest first, capped at MAX_DIGEST_ITEMS.
 */
export function selectDigestItems<T extends DigestCandidate>(items: readonly T[], prefs: readonly PreferenceLike[], cadence: DigestCadence): T[] {
  return items
    .filter((n) => !n.readAt && !n.digestedAt)
    .filter((n) => {
      const p = resolvePreference(prefs, 'email', n.type);
      return p.enabled && p.digestFrequency === cadence;
    })
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, MAX_DIGEST_ITEMS);
}

/** Does any of the user's email preferences use this digest cadence? */
export function usesCadence(prefs: readonly PreferenceLike[], cadence: DigestCadence): boolean {
  return prefs.some((p) => p.channel === 'email' && p.enabled && p.digestFrequency === cadence);
}

/** GET /notifications/preferences shape: one effective 'all' row per channel + saved overrides. */
export function toPreferencesView(prefs: readonly PreferenceLike[]): { channels: NotificationPreferenceDto[]; overrides: NotificationPreferenceDto[] } {
  const view = (p: PreferenceLike): NotificationPreferenceDto => ({
    channel: p.channel,
    notificationType: p.notificationType as NotificationPreferenceDto['notificationType'],
    enabled: p.enabled,
    digestFrequency: p.digestFrequency,
  });
  return {
    channels: NOTIFICATION_CHANNELS.map((c) => view(prefs.find((p) => p.channel === c && p.notificationType === 'all') ?? defaultPreference(c))),
    overrides: prefs
      .filter((p) => p.notificationType !== 'all')
      .sort((a, b) => a.channel.localeCompare(b.channel) || a.notificationType.localeCompare(b.notificationType))
      .map(view),
  };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function renderDigestEmail(input: { name: string; cadence: DigestCadence; items: readonly DigestCandidate[]; webUrl: string }): { subject: string; html: string; text: string } {
  const label = input.cadence === 'daily' ? 'Daily' : 'Weekly';
  const n = input.items.length;
  const subject = `${label} digest: ${n} unread notification${n === 1 ? '' : 's'}`;
  const href = (link: string | null) => `${input.webUrl}${link ?? '/'}`;
  const li = input.items
    .map((i) => `<li><a href="${escapeHtml(href(i.link))}">${escapeHtml(i.title)}</a>${i.body ? `<br/><span style="color:#666">${escapeHtml(i.body)}</span>` : ''}</li>`)
    .join('');
  const html = `<p>Hi ${escapeHtml(input.name)},</p><p>Here is your ${label.toLowerCase()} summary of unread notifications:</p><ul>${li}</ul><p><a href="${escapeHtml(input.webUrl)}/settings/notifications">Change notification preferences</a></p>`;
  const text = [`Hi ${input.name},`, '', `${label} summary of unread notifications:`, ...input.items.map((i) => `- ${i.title}${i.body ? `: ${i.body}` : ''} (${href(i.link)})`)].join('\n');
  return { subject, html, text };
}
