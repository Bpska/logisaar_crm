import type { Notification } from '@prisma/client';
import { NotificationDigestService } from './notification-digest.service';
import type { PreferenceLike } from './notification-preferences';
import { NotificationsService } from './notifications.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NOW = new Date('2026-11-06T12:00:00Z');

const row = (over: Partial<Notification> = {}): Notification => ({
  id: 'n1', organizationId: ORG, userId: USER, type: 'task_assigned', title: 'T', body: null, link: '/tasks', entityType: null, entityId: null,
  data: {}, readAt: null, digestedAt: null, createdAt: NOW, updatedAt: NOW, deletedAt: null, ...over,
});
const flush = () => new Promise((r) => setImmediate(r));

function setup(prefs: PreferenceLike[]) {
  const repo = { create: jest.fn((_o: string, data: Partial<Notification>) => Promise.resolve(row({ type: data.type }))) };
  const gateway = { emitToUser: jest.fn() };
  const preferences = { forUser: jest.fn(() => Promise.resolve(prefs)) };
  const prefRows = { recipient: jest.fn(() => Promise.resolve({ email: 'u@acme.test', name: 'U' })) };
  const mailer = { sendImmediate: jest.fn(() => Promise.resolve(true)) };
  const service = new NotificationsService(repo as never, gateway as never, preferences as never, prefRows as never, mailer as never);
  return { service, repo, gateway, mailer };
}

describe('NotificationsService.create respects preferences', () => {
  it('no preferences: stores the row and pushes in-app, no email', async () => {
    const { service, repo, gateway, mailer } = setup([]);
    await service.create({ organizationId: ORG, userId: USER, type: 'task_assigned', title: 'T' });
    await flush();
    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(gateway.emitToUser).toHaveBeenCalledTimes(1);
    expect(mailer.sendImmediate).not.toHaveBeenCalled();
  });

  it('in-app disabled: the row is still stored (bell/inbox), but not pushed', async () => {
    const { service, repo, gateway } = setup([{ channel: 'in_app', notificationType: 'all', enabled: false, digestFrequency: 'immediate' }]);
    await service.create({ organizationId: ORG, userId: USER, type: 'task_assigned', title: 'T' });
    expect(repo.create).toHaveBeenCalledTimes(1);
    expect(gateway.emitToUser).not.toHaveBeenCalled();
  });

  it('email immediate for one type only: emails that type, not others; daily is left to the digest', async () => {
    const { service, mailer } = setup([
      { channel: 'email', notificationType: 'all', enabled: true, digestFrequency: 'daily' },
      { channel: 'email', notificationType: 'invoice_paid', enabled: true, digestFrequency: 'immediate' },
    ]);
    await service.create({ organizationId: ORG, userId: USER, type: 'invoice_paid', title: 'Paid' });
    await service.create({ organizationId: ORG, userId: USER, type: 'task_assigned', title: 'T' });
    await flush();
    expect(mailer.sendImmediate).toHaveBeenCalledTimes(1);
    expect(mailer.sendImmediate).toHaveBeenCalledWith({ email: 'u@acme.test', name: 'U' }, expect.objectContaining({ type: 'invoice_paid' }));
  });

  it('a preference lookup failure falls back to in-app only and never fails the caller', async () => {
    const { service, gateway } = setup([]);
    (service as unknown as { preferences: { forUser: jest.Mock } }).preferences.forUser.mockRejectedValueOnce(new Error('db down'));
    await expect(service.create({ organizationId: ORG, userId: USER, type: 'system', title: 'T' })).resolves.toMatchObject({ id: 'n1' });
    expect(gateway.emitToUser).toHaveBeenCalled();
  });
});

describe('NotificationDigestService', () => {
  function digestSetup(opts: { last: Date | null; pending: Notification[]; prefs: PreferenceLike[] }) {
    const notifications = { pendingForDigest: jest.fn(() => Promise.resolve(opts.pending)), markDigested: jest.fn(() => Promise.resolve({ count: 0 })) };
    const prefsRepo = {
      digestRecipients: jest.fn(() => Promise.resolve([{ organizationId: ORG, userId: USER }])),
      lastDigestAt: jest.fn(() => Promise.resolve(opts.last)),
      recipient: jest.fn(() => Promise.resolve({ email: 'u@acme.test', name: 'U' })),
      markDigestSent: jest.fn(() => Promise.resolve()),
    };
    const prefs = { forUser: jest.fn(() => Promise.resolve(opts.prefs)) };
    const mailer = { webUrl: 'https://crm.test', sendDigest: jest.fn(() => Promise.resolve()) };
    return { service: new NotificationDigestService(notifications as never, prefsRepo as never, prefs as never, mailer as never), notifications, prefsRepo, mailer };
  }
  const daily: PreferenceLike[] = [{ channel: 'email', notificationType: 'all', enabled: true, digestFrequency: 'daily' }];

  it('emails one batched digest, then stamps the items and the cadence', async () => {
    const pending = [row({ id: 'a' }), row({ id: 'b', type: 'mention' })];
    const { service, notifications, prefsRepo, mailer } = digestSetup({ last: null, pending, prefs: daily });
    const res = await service.run('daily', NOW);
    expect(res).toEqual({ cadence: 'daily', usersConsidered: 1, digestsSent: 1, notificationsDigested: 2 });
    expect(mailer.sendDigest).toHaveBeenCalledTimes(1);
    expect(mailer.sendDigest).toHaveBeenCalledWith({ email: 'u@acme.test', name: 'U' }, expect.objectContaining({ subject: 'Daily digest: 2 unread notifications' }));
    expect(notifications.markDigested).toHaveBeenCalledWith(ORG, USER, ['a', 'b'], NOW);
    expect(prefsRepo.markDigestSent).toHaveBeenCalledWith(ORG, USER, 'daily', NOW);
  });

  it('does nothing before the period has elapsed', async () => {
    const { service, mailer, notifications } = digestSetup({ last: new Date(NOW.getTime() - 2 * 60 * 60 * 1000), pending: [row()], prefs: daily });
    expect((await service.run('daily', NOW)).digestsSent).toBe(0);
    expect(notifications.pendingForDigest).not.toHaveBeenCalled();
    expect(mailer.sendDigest).not.toHaveBeenCalled();
  });

  it('a failed send leaves items un-digested for the next run', async () => {
    const { service, mailer, notifications } = digestSetup({ last: null, pending: [row()], prefs: daily });
    mailer.sendDigest.mockRejectedValueOnce(new Error('smtp down'));
    expect((await service.run('daily', NOW)).digestsSent).toBe(0);
    expect(notifications.markDigested).not.toHaveBeenCalled();
  });
});
