import { describe, expect, it } from 'vitest';
import { addOverride, describeRow, removeOverride, setChannel, setOverride, toFormState, toPayload, validatePreferences } from './preferences-model';

const defaults = {
  channels: [
    { channel: 'in_app', notificationType: 'all', enabled: true, digestFrequency: 'immediate' },
    { channel: 'email', notificationType: 'all', enabled: false, digestFrequency: 'off' },
    { channel: 'whatsapp', notificationType: 'all', enabled: false, digestFrequency: 'off' },
    { channel: 'push', notificationType: 'all', enabled: false, digestFrequency: 'off' },
  ],
  overrides: [],
} as const;

describe('notification preferences form model', () => {
  it('maps the API response to form rows ("off" = disabled, unsupported frequency normalised)', () => {
    const s = toFormState({ ...defaults, overrides: [{ channel: 'push', notificationType: 'mention', enabled: true, digestFrequency: 'daily' }] } as never);
    expect(s.channels).toEqual([
      { channel: 'in_app', enabled: true, digestFrequency: 'immediate' },
      { channel: 'email', enabled: false, digestFrequency: 'immediate' },
      { channel: 'whatsapp', enabled: false, digestFrequency: 'immediate' },
      { channel: 'push', enabled: false, digestFrequency: 'immediate' },
    ]);
    expect(s.overrides).toEqual([{ channel: 'push', notificationType: 'mention', enabled: true, digestFrequency: 'immediate' }]);
    expect(toFormState(undefined).channels[0]).toEqual({ channel: 'in_app', enabled: true, digestFrequency: 'immediate' });
  });

  it('builds the PUT payload: every channel row explicitly, disabled rows as "off", then overrides', () => {
    let s = toFormState(defaults as never);
    s = setChannel(s, 'email', { enabled: true, digestFrequency: 'daily' });
    s = addOverride(s, 'invoice_paid');
    expect(toPayload(s)).toEqual([
      { channel: 'in_app', notificationType: 'all', enabled: true, digestFrequency: 'immediate' },
      { channel: 'email', notificationType: 'all', enabled: true, digestFrequency: 'daily' },
      { channel: 'whatsapp', notificationType: 'all', enabled: false, digestFrequency: 'off' },
      { channel: 'push', notificationType: 'all', enabled: false, digestFrequency: 'off' },
      { channel: 'email', notificationType: 'invoice_paid', enabled: true, digestFrequency: 'immediate' },
    ]);
  });

  it('switching an override to a channel without digests resets its frequency', () => {
    let s = addOverride(toFormState(defaults as never));
    s = setOverride(s, 0, { digestFrequency: 'weekly' });
    expect(s.overrides[0]!.digestFrequency).toBe('weekly');
    s = setOverride(s, 0, { channel: 'whatsapp' });
    expect(s.overrides[0]).toMatchObject({ channel: 'whatsapp', digestFrequency: 'immediate' });
    expect(removeOverride(s, 0).overrides).toEqual([]);
  });

  it('flags duplicate per-type rules', () => {
    const s = addOverride(addOverride(toFormState(defaults as never), 'mention'), 'mention');
    expect(validatePreferences(s)).toEqual({ 'override-1': 'Duplicate rule for this channel and type' });
    expect(validatePreferences(toFormState(defaults as never))).toEqual({});
  });

  it('describes what each row means', () => {
    expect(describeRow({ channel: 'email', enabled: true, digestFrequency: 'daily' })).toMatch(/one email a day/);
    expect(describeRow({ channel: 'in_app', enabled: false, digestFrequency: 'immediate' })).toMatch(/Still listed in the bell/);
    expect(describeRow({ channel: 'push', enabled: false, digestFrequency: 'immediate' })).toBe('Not sent');
  });
});
