import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { LeadWebhooksService } from './lead-webhooks.service';

function setup(env: Record<string, string | undefined> = { WEBSITE_LEADS_WEBHOOK_SECRET: 's3cret', GOOGLE_LEADS_WEBHOOK_KEY: 'gkey' }) {
  const seen = new Set<string>();
  const logs = {
    resolveOrganizationId: jest.fn().mockResolvedValue('org-1'),
    // Mimics the unique (provider, eventId) constraint.
    begin: jest.fn(({ provider, eventId }: { provider: string; eventId: string }) => {
      const key = `${provider}:${eventId}`;
      const duplicate = seen.has(key);
      seen.add(key);
      return Promise.resolve({ log: { id: `log-${key}` }, duplicate });
    }),
    finish: jest.fn().mockResolvedValue(undefined),
  };
  let n = 0;
  const intake = { create: jest.fn(() => Promise.resolve({ id: `lead-${++n}` })) };
  const config = { get: jest.fn((k: string) => env[k]) };
  const service = new LeadWebhooksService(logs as never, intake as never, config as never);
  return { service, logs, intake };
}

const form = { submissionId: 'sub-42', name: 'Web Lead', email: 'web@lead.in', service_interest: 'website', budget_inr: '120000' };

describe('LeadWebhooksService idempotency', () => {
  it('creates one lead per website submission id, re-deliveries are duplicates', async () => {
    const { service, intake } = setup();
    const first = await service.website(form, 's3cret', {});
    const again = await service.website(form, 's3cret', {});
    expect(first).toMatchObject({ received: 1, created: 1, duplicates: 0, leadIds: ['lead-1'] });
    expect(again).toMatchObject({ received: 1, created: 0, duplicates: 1, leadIds: [] });
    expect(intake.create).toHaveBeenCalledTimes(1);
    expect(intake.create).toHaveBeenCalledWith('org-1', expect.objectContaining({ email: 'web@lead.in', estimatedValue: '120000.00', serviceInterest: ['website'] }), expect.objectContaining({ actor: null, activityType: 'form_submission' }));
  });

  it('derives a stable event id from the payload when none is sent', async () => {
    const { service, intake } = setup();
    const { submissionId: _id, ...noId } = form;
    void _id;
    await service.website(noId, 's3cret', {});
    await service.website({ ...noId }, 's3cret', {});
    expect(intake.create).toHaveBeenCalledTimes(1);
  });

  it('is idempotent for Google leads by lead_id', async () => {
    const { service, intake } = setup();
    const body = { google_key: 'gkey', lead_id: 'G-1', user_column_data: [{ column_id: 'FULL_NAME', string_value: 'G Lead' }, { column_id: 'PHONE_NUMBER', string_value: '+919000000002' }] };
    await service.google(body, {});
    const dup = await service.google(body, {});
    expect(dup.duplicates).toBe(1);
    expect(intake.create).toHaveBeenCalledTimes(1);
  });

  it('marks the log failed (retryable) when lead creation throws', async () => {
    const { service, intake, logs } = setup();
    intake.create.mockRejectedValueOnce(new Error('db down'));
    const res = await service.website(form, 's3cret', {});
    expect(res.failed).toBe(1);
    expect(logs.finish).toHaveBeenCalledWith(expect.any(String), 'failed', 'db down');
  });

  it('rejects bad secrets (401) and unconfigured providers (503)', async () => {
    const { service } = setup();
    await expect(service.website(form, 'nope', {})).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.google({ google_key: 'bad' }, {})).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(setup({}).service.website(form, 's3cret', {})).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.meta(Buffer.from('{}'), 'sha256=00', {}, {})).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
