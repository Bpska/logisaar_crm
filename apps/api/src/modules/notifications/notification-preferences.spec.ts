import {
  type DigestCandidate,
  isDigestDue,
  planDelivery,
  type PreferenceLike,
  renderDigestEmail,
  resolvePreference,
  selectDigestItems,
  toPreferencesView,
  usesCadence,
} from './notification-preferences';

const pref = (p: Partial<PreferenceLike> & Pick<PreferenceLike, 'channel'>): PreferenceLike => ({ notificationType: 'all', enabled: true, digestFrequency: 'immediate', ...p });
const NOW = new Date('2026-11-06T12:00:00Z');
const H = 60 * 60 * 1000;
const n = (id: string, type: string, over: Partial<DigestCandidate> = {}): DigestCandidate => ({
  id, type, title: `T ${id}`, body: null, link: `/x/${id}`, createdAt: new Date(NOW.getTime() - Number(id) * H), readAt: null, digestedAt: null, ...over,
});

describe('notification preference resolution', () => {
  it('defaults: in-app on, every other channel off', () => {
    expect(planDelivery([], 'task_assigned')).toEqual({ realtime: true, immediate: [], digest: [] });
  });

  it('a type-specific row overrides the channel-wide row', () => {
    const prefs = [pref({ channel: 'email', digestFrequency: 'daily' }), pref({ channel: 'email', notificationType: 'invoice_paid', digestFrequency: 'immediate' })];
    expect(resolvePreference(prefs, 'email', 'invoice_paid').digestFrequency).toBe('immediate');
    expect(resolvePreference(prefs, 'email', 'task_due').digestFrequency).toBe('daily');
    expect(planDelivery(prefs, 'invoice_paid')).toEqual({ realtime: true, immediate: ['email'], digest: [] });
    expect(planDelivery(prefs, 'task_due')).toEqual({ realtime: true, immediate: [], digest: [{ channel: 'email', cadence: 'daily' }] });
  });

  it('skips disabled channels and "off"; disabling in-app only stops the realtime push', () => {
    const prefs = [
      pref({ channel: 'in_app', enabled: false }),
      pref({ channel: 'email', enabled: false, digestFrequency: 'immediate' }),
      pref({ channel: 'whatsapp', digestFrequency: 'off' }),
      pref({ channel: 'push' }),
      pref({ channel: 'email', notificationType: 'mention', enabled: true, digestFrequency: 'weekly' }),
    ];
    expect(planDelivery(prefs, 'deal_won')).toEqual({ realtime: false, immediate: ['push'], digest: [] });
    expect(planDelivery(prefs, 'mention')).toEqual({ realtime: false, immediate: ['push'], digest: [{ channel: 'email', cadence: 'weekly' }] });
  });

  it('toPreferencesView fills channel defaults and lists overrides', () => {
    const view = toPreferencesView([pref({ channel: 'email', digestFrequency: 'daily' }), pref({ channel: 'email', notificationType: 'mention', enabled: false })]);
    expect(view.channels.map((c) => [c.channel, c.enabled, c.digestFrequency])).toEqual([
      ['in_app', true, 'immediate'],
      ['email', true, 'daily'],
      ['whatsapp', false, 'off'],
      ['push', false, 'off'],
    ]);
    expect(view.overrides).toEqual([{ channel: 'email', notificationType: 'mention', enabled: false, digestFrequency: 'immediate' }]);
  });
});

describe('digest batching', () => {
  it('is due on first run, then once per period (with 1h slack for the hourly tick)', () => {
    expect(isDigestDue(null, 'daily', NOW)).toBe(true);
    expect(isDigestDue(new Date(NOW.getTime() - 22 * H), 'daily', NOW)).toBe(false);
    expect(isDigestDue(new Date(NOW.getTime() - 23 * H), 'daily', NOW)).toBe(true);
    expect(isDigestDue(new Date(NOW.getTime() - 3 * 24 * H), 'weekly', NOW)).toBe(false);
    expect(isDigestDue(new Date(NOW.getTime() - 7 * 24 * H), 'weekly', NOW)).toBe(true);
  });

  it('batches only unread, un-digested items whose effective email cadence matches, oldest first', () => {
    const prefs = [pref({ channel: 'email', digestFrequency: 'daily' }), pref({ channel: 'email', notificationType: 'mention', digestFrequency: 'weekly' }), pref({ channel: 'email', notificationType: 'deal_lost', enabled: false })];
    const items = [
      n('1', 'task_due'),
      n('2', 'task_assigned'),
      n('3', 'mention'),
      n('4', 'deal_lost'),
      n('5', 'task_due', { readAt: NOW }),
      n('6', 'task_due', { digestedAt: NOW }),
    ];
    expect(selectDigestItems(items, prefs, 'daily').map((i) => i.id)).toEqual(['2', '1']);
    expect(selectDigestItems(items, prefs, 'weekly').map((i) => i.id)).toEqual(['3']);
    expect(selectDigestItems(items, [], 'daily')).toEqual([]);
  });

  it('caps a digest at 50 items', () => {
    const prefs = [pref({ channel: 'email', digestFrequency: 'daily' })];
    const items = Array.from({ length: 70 }, (_, i) => n(String(i + 1), 'system'));
    expect(selectDigestItems(items, prefs, 'daily')).toHaveLength(50);
  });

  it('usesCadence only looks at enabled email rows', () => {
    expect(usesCadence([pref({ channel: 'email', digestFrequency: 'weekly' })], 'weekly')).toBe(true);
    expect(usesCadence([pref({ channel: 'email', digestFrequency: 'weekly', enabled: false })], 'weekly')).toBe(false);
    expect(usesCadence([pref({ channel: 'push', digestFrequency: 'weekly' })], 'weekly')).toBe(false);
  });

  it('renders an escaped digest email with deep links', () => {
    const mail = renderDigestEmail({ name: 'A <b>', cadence: 'daily', items: [n('1', 'system', { title: 'Hi & bye' })], webUrl: 'https://crm.test' });
    expect(mail.subject).toBe('Daily digest: 1 unread notification');
    expect(mail.html).toContain('A &lt;b&gt;');
    expect(mail.html).toContain('href="https://crm.test/x/1"');
    expect(mail.html).toContain('Hi &amp; bye');
    expect(mail.text).toContain('- Hi & bye (https://crm.test/x/1)');
  });
});
