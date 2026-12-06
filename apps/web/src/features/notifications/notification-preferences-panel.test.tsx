import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NotificationPreferencesForm } from './notification-preferences-panel';
import { toFormState } from './preferences-model';

const initial = toFormState({
  channels: [
    { channel: 'in_app', notificationType: 'all', enabled: true, digestFrequency: 'immediate' },
    { channel: 'email', notificationType: 'all', enabled: false, digestFrequency: 'off' },
    { channel: 'whatsapp', notificationType: 'all', enabled: false, digestFrequency: 'off' },
    { channel: 'push', notificationType: 'all', enabled: false, digestFrequency: 'off' },
  ],
  overrides: [],
});

describe('NotificationPreferencesForm', () => {
  it('enables email as a daily digest plus an immediate per-type rule, and saves the full payload', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<NotificationPreferencesForm initial={initial} onSave={onSave} />);

    const emailFreq = screen.getByRole('combobox', { name: 'Email frequency' });
    expect(emailFreq).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Email notifications' }));
    expect(emailFreq).toBeEnabled();
    await user.selectOptions(emailFreq, 'daily');
    expect(screen.getByText('Unread items batched into one email a day')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Add rule/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Notification type' }), 'invoice_paid');
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));

    expect(onSave).toHaveBeenCalledWith([
      { channel: 'in_app', notificationType: 'all', enabled: true, digestFrequency: 'immediate' },
      { channel: 'email', notificationType: 'all', enabled: true, digestFrequency: 'daily' },
      { channel: 'whatsapp', notificationType: 'all', enabled: false, digestFrequency: 'off' },
      { channel: 'push', notificationType: 'all', enabled: false, digestFrequency: 'off' },
      { channel: 'email', notificationType: 'invoice_paid', enabled: true, digestFrequency: 'immediate' },
    ]);
  });

  it('only offers digests for email, and blocks saving duplicate rules', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<NotificationPreferencesForm initial={initial} onSave={onSave} />);
    const waOptions = Array.from((screen.getByRole('combobox', { name: 'WhatsApp frequency' }) as HTMLSelectElement).options).map((o) => o.value);
    expect(waOptions).toEqual(['immediate']);

    await user.click(screen.getByRole('button', { name: /Add rule/ }));
    await user.click(screen.getByRole('button', { name: /Add rule/ }));
    expect(screen.getByText('Duplicate rule for this channel and type')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save preferences' })).toBeDisabled();

    await user.click(screen.getAllByRole('button', { name: 'Remove rule' })[1]!);
    expect(screen.queryByText('Duplicate rule for this channel and type')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('turning in-app off keeps the bell listing (explained) and saves it as off', async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<NotificationPreferencesForm initial={initial} onSave={onSave} />);
    await user.click(screen.getByRole('checkbox', { name: 'In-app notifications' }));
    expect(screen.getByText('Still listed in the bell, but no live pop-ups')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save preferences' }));
    expect(onSave.mock.calls[0]![0][0]).toEqual({ channel: 'in_app', notificationType: 'all', enabled: false, digestFrequency: 'off' });
  });
});
