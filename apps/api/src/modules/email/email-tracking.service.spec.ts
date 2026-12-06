import type { ConfigService } from '@nestjs/config';
import type { MessagesRepository } from '../comms/comms.repository';
import { BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD, EmailTrackingService } from './email-tracking.service';
import type { EmailEventsRepository, UnsubscribesRepository } from './email-hub.repository';

const ORG = 'org-1';

function setup(env: Record<string, string | undefined> = {}) {
  const events = {
    create: jest.fn().mockResolvedValue({ id: 'evt-1' }),
    countRecentBounces: jest.fn().mockResolvedValue(0),
  };
  const messages = {
    unscopedFindById: jest.fn().mockResolvedValue({ id: 'msg-1', organizationId: ORG }),
  };
  const unsubscribes = {
    isUnsubscribed: jest.fn().mockResolvedValue(false),
    create: jest.fn().mockResolvedValue({ id: 'unsub-1' }),
  };
  const config = { get: (k: string) => env[k] };
  const service = new EmailTrackingService(
    events as unknown as EmailEventsRepository,
    messages as unknown as MessagesRepository,
    unsubscribes as unknown as UnsubscribesRepository,
    config as unknown as ConfigService,
  );
  return { service, events, messages, unsubscribes };
}

describe('EmailTrackingService URL builders', () => {
  it('builds a pixel URL under /api/v1', () => {
    const { service } = setup({ API_PUBLIC_URL: 'https://app.test' });
    expect(service.pixelUrl('msg-1')).toBe('https://app.test/api/v1/e/msg-1/pixel.png');
  });

  it('builds a click URL with the target encoded', () => {
    const { service } = setup({ API_PUBLIC_URL: 'https://app.test' });
    expect(service.clickUrl('msg-1', 'https://x.com/a?b=1')).toBe(
      `https://app.test/api/v1/e/msg-1/click?url=${encodeURIComponent('https://x.com/a?b=1')}`,
    );
  });

  it('falls back to API_PORT when API_PUBLIC_URL is unset', () => {
    const { service } = setup({ API_PORT: '5000' });
    expect(service.pixelUrl('m')).toBe('http://localhost:5000/api/v1/e/m/pixel.png');
  });

  it('builds a stable, verifiable unsubscribe URL', () => {
    const { service } = setup({ API_PUBLIC_URL: 'https://app.test', ENCRYPTION_KEY: 'secret' });
    const url = service.unsubscribeUrl(ORG, 'a@b.com');
    expect(url).toMatch(/^https:\/\/app\.test\/api\/v1\/public\/unsubscribe\/.+\..+$/);
  });
});

describe('EmailTrackingService.recordOpen', () => {
  it('records an open event scoped to the message organization', async () => {
    const { service, events, messages } = setup();
    await service.recordOpen('msg-1', { ip: '1.2.3.4', userAgent: 'ua' });
    expect(messages.unscopedFindById).toHaveBeenCalledWith('msg-1');
    expect(events.create).toHaveBeenCalledWith(ORG, { messageId: 'msg-1', type: 'open', ip: '1.2.3.4', userAgent: 'ua' });
  });

  it('is a no-op for an unknown message', async () => {
    const { service, events, messages } = setup();
    messages.unscopedFindById.mockResolvedValue(null);
    await service.recordOpen('nope', {});
    expect(events.create).not.toHaveBeenCalled();
  });
});

describe('EmailTrackingService.recordClick', () => {
  it('records a click and returns the URL when it is safe', async () => {
    const { service, events } = setup();
    const result = await service.recordClick('msg-1', 'https://example.com', { ip: '1.1.1.1' });
    expect(result).toBe('https://example.com');
    expect(events.create).toHaveBeenCalledWith(ORG, { messageId: 'msg-1', type: 'click', url: 'https://example.com', ip: '1.1.1.1', userAgent: null });
  });

  it('returns null and records nothing for an unsafe redirect (open-redirect protection)', async () => {
    const { service, events } = setup();
    const result = await service.recordClick('msg-1', 'javascript:alert(1)', {});
    expect(result).toBeNull();
    expect(events.create).not.toHaveBeenCalled();
  });

  it('returns null when no url is given', async () => {
    const { service, events } = setup();
    expect(await service.recordClick('msg-1', undefined, {})).toBeNull();
    expect(events.create).not.toHaveBeenCalled();
  });

  it('returns null for an unknown message without recording', async () => {
    const { service, events, messages } = setup();
    messages.unscopedFindById.mockResolvedValue(null);
    expect(await service.recordClick('nope', 'https://example.com', {})).toBeNull();
    expect(events.create).not.toHaveBeenCalled();
  });
});

describe('EmailTrackingService.recordBounce', () => {
  it('records the bounce but does not auto-unsubscribe below the threshold', async () => {
    const { service, events, unsubscribes } = setup();
    events.countRecentBounces.mockResolvedValue(BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD - 1);
    await service.recordBounce(ORG, 'msg-1', 'a@b.com');
    expect(events.create).toHaveBeenCalledWith(ORG, { messageId: 'msg-1', type: 'bounce' }, undefined);
    expect(unsubscribes.create).not.toHaveBeenCalled();
  });

  it('auto-unsubscribes once the bounce threshold is reached', async () => {
    const { service, events, unsubscribes } = setup({ ENCRYPTION_KEY: 'secret' });
    events.countRecentBounces.mockResolvedValue(BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD);
    await service.recordBounce(ORG, 'msg-1', 'A@B.com');
    expect(unsubscribes.create).toHaveBeenCalledWith(
      ORG,
      expect.objectContaining({ email: 'a@b.com', source: 'bounce_threshold' }),
      undefined,
    );
  });

  it('does not auto-unsubscribe a second time if already unsubscribed', async () => {
    const { service, events, unsubscribes } = setup();
    events.countRecentBounces.mockResolvedValue(BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD);
    unsubscribes.isUnsubscribed.mockResolvedValue(true);
    await service.recordBounce(ORG, 'msg-1', 'a@b.com');
    expect(unsubscribes.create).not.toHaveBeenCalled();
  });
});
