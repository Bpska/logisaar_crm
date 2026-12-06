import { createHash, timingSafeEqual } from 'node:crypto';
import { ForbiddenException, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { LeadSource } from '@logisaar/shared-types';
import type { Prisma } from '@prisma/client';
import { verifyMetaSignature } from '../whatsapp/lib/webhook';
import type { LeadWebhookProvider } from './lead-capture.repository';
import { LeadWebhookLogRepository } from './lead-capture.repository';
import { LeadIntakeService } from './lead-intake.service';
import type { InboundLead } from './lib/inbound-fields';
import { googleColumnsToBag, mapInboundFields, metaFieldDataToBag } from './lib/inbound-fields';

export interface LeadWebhookOutcome {
  received: number;
  created: number;
  duplicates: number;
  ignored: number;
  failed: number;
  leadIds: string[];
}

type Headers = Record<string, string | string[] | undefined>;

const PROVIDER_SOURCE: Record<LeadWebhookProvider, LeadSource> = { website_form: 'website', meta_leadgen: 'meta_ads', google_leadgen: 'google_ads' };
const PROVIDER_LABEL: Record<LeadWebhookProvider, string> = { website_form: 'Website form', meta_leadgen: 'Meta lead ad', google_leadgen: 'Google lead form' };

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Headers worth keeping in webhooks_log (never secrets). */
function storedHeaders(h: Headers): Prisma.InputJsonObject {
  const keep = ['user-agent', 'content-type', 'x-request-id', 'x-forwarded-for'];
  return Object.fromEntries(keep.filter((k) => typeof h[k] === 'string').map((k) => [k, h[k] as string]));
}

/** Pure: stable event id for payloads without one (sha256 of the canonical JSON). */
export function payloadEventId(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload ?? null)).digest('hex').slice(0, 40);
}

/**
 * Inbound lead webhooks (website form, Meta Lead Ads, Google Lead Form Extensions). Each event is
 * idempotent through webhooks_log(provider, eventId): re-deliveries are acknowledged as duplicates
 * and never create a second lead. Missing provider secrets -> 503 with a clear message.
 */
@Injectable()
export class LeadWebhooksService {
  private readonly logger = new Logger(LeadWebhooksService.name);

  constructor(
    private readonly logs: LeadWebhookLogRepository,
    private readonly intake: LeadIntakeService,
    private readonly config: ConfigService,
  ) {}

  // ----- Website ---------------------------------------------------------------

  async website(payload: unknown, secretHeader: string | undefined, headers: Headers, orgSlug?: string): Promise<LeadWebhookOutcome> {
    const secret = this.config.get<string>('WEBSITE_LEADS_WEBHOOK_SECRET');
    if (!secret) throw new ServiceUnavailableException('Website lead webhook is not configured (WEBSITE_LEADS_WEBHOOK_SECRET)');
    if (!secretHeader || !safeEqual(secretHeader, secret)) throw new UnauthorizedException({ message: 'Invalid webhook secret' });
    const body = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const fields = (body.fields && typeof body.fields === 'object' ? body.fields : body) as Record<string, unknown>;
    const rawId = body.submissionId ?? body.submission_id ?? body.eventId ?? body.id;
    const eventId = typeof rawId === 'string' || typeof rawId === 'number' ? `web:${rawId}` : `web:${payloadEventId(fields)}`;
    const outcome = emptyOutcome();
    await this.processOne(outcome, 'website_form', { eventId, eventType: 'form_submission', payload: body, headers, orgSlug, signatureValid: true }, () => mapInboundFields(fields, 'website'));
    return outcome;
  }

  // ----- Meta Lead Ads -------------------------------------------------------------

  verifyMeta(mode?: string, token?: string, challenge?: string): string {
    const expected = this.config.get<string>('META_LEADS_VERIFY_TOKEN');
    if (mode !== 'subscribe' || !expected || !token || !safeEqual(token, expected)) throw new ForbiddenException({ message: 'Webhook verification failed' });
    return challenge ?? '';
  }

  async meta(rawBody: Buffer | string | undefined, signature: string | undefined, payload: unknown, headers: Headers, orgSlug?: string): Promise<LeadWebhookOutcome> {
    const appSecret = this.config.get<string>('META_APP_SECRET');
    if (!appSecret) throw new ServiceUnavailableException('Meta lead webhook is not configured (META_APP_SECRET)');
    if (!verifyMetaSignature(rawBody, signature, appSecret)) throw new UnauthorizedException({ message: 'Invalid webhook signature' });
    const outcome = emptyOutcome();
    const body = (payload ?? {}) as { entry?: { id?: string; changes?: { field?: string; value?: Record<string, unknown> }[] }[] };
    for (const entry of body.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== 'leadgen' || !change.value) continue;
        const value = change.value;
        const leadgenId = String(value.leadgen_id ?? value.id ?? '');
        if (!leadgenId) continue;
        await this.processOne(
          outcome,
          'meta_leadgen',
          { eventId: `meta:${leadgenId}`, eventType: 'leadgen', payload: value, headers, orgSlug, signatureValid: true },
          async () => {
            const fieldData = value.field_data ?? (await this.fetchMetaLead(leadgenId));
            const mapped = mapInboundFields({ ...metaFieldDataToBag(fieldData), campaign_name: value.campaign_name, ad_name: value.ad_name }, 'meta_ads');
            return mapped ? { ...mapped, utmSource: mapped.utmSource ?? 'facebook', utmMedium: mapped.utmMedium ?? 'paid_social' } : null;
          },
          { formId: value.form_id, pageId: value.page_id ?? entry.id, adId: value.ad_id },
        );
      }
    }
    return outcome;
  }

  /** Graph API lookup when the webhook only carries the leadgen id (the normal Meta behaviour). */
  private async fetchMetaLead(leadgenId: string): Promise<unknown> {
    const token = this.config.get<string>('META_PAGE_ACCESS_TOKEN');
    if (!token) throw new Error('META_PAGE_ACCESS_TOKEN is not configured; cannot fetch lead details');
    const version = this.config.get<string>('META_GRAPH_VERSION') ?? 'v19.0';
    const res = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(leadgenId)}?fields=field_data,created_time,ad_id,form_id&access_token=${encodeURIComponent(token)}`);
    const json = (await res.json().catch(() => ({}))) as { field_data?: unknown; error?: { message?: string } };
    if (!res.ok) throw new Error(`Meta Graph API error ${res.status}: ${json.error?.message ?? 'unknown'}`);
    return json.field_data;
  }

  // ----- Google Lead Form Extensions --------------------------------------------------

  async google(payload: unknown, headers: Headers, orgSlug?: string): Promise<LeadWebhookOutcome> {
    const key = this.config.get<string>('GOOGLE_LEADS_WEBHOOK_KEY');
    if (!key) throw new ServiceUnavailableException('Google lead webhook is not configured (GOOGLE_LEADS_WEBHOOK_KEY)');
    const body = (payload ?? {}) as Record<string, unknown>;
    if (typeof body.google_key !== 'string' || !safeEqual(body.google_key, key)) throw new UnauthorizedException({ message: 'Invalid google_key' });
    const leadId = String(body.lead_id ?? '') || payloadEventId(body.user_column_data);
    const outcome = emptyOutcome();
    const { google_key: _omit, ...stored } = body;
    void _omit;
    await this.processOne(
      outcome,
      'google_leadgen',
      { eventId: `google:${leadId}`, eventType: body.is_test ? 'lead_test' : 'lead', payload: stored, headers, orgSlug, signatureValid: true },
      () => {
        const mapped = mapInboundFields({ ...googleColumnsToBag(body.user_column_data), campaign: body.campaign_id }, 'google_ads');
        return mapped ? { ...mapped, utmSource: mapped.utmSource ?? 'google', utmMedium: mapped.utmMedium ?? 'cpc' } : null;
      },
      { formId: body.form_id, campaignId: body.campaign_id, gclid: body.gcl_id, isTest: Boolean(body.is_test) },
    );
    return outcome;
  }

  // ----- Shared ---------------------------------------------------------------------

  private async processOne(
    outcome: LeadWebhookOutcome,
    provider: LeadWebhookProvider,
    evt: { eventId: string; eventType: string; payload: unknown; headers: Headers; orgSlug?: string; signatureValid: boolean },
    map: () => InboundLead | null | Promise<InboundLead | null>,
    extraMeta: Record<string, unknown> = {},
  ): Promise<void> {
    outcome.received++;
    const organizationId = await this.logs.resolveOrganizationId(evt.orgSlug);
    const { log, duplicate } = await this.logs.begin({
      provider,
      organizationId,
      eventId: evt.eventId.slice(0, 200),
      eventType: evt.eventType,
      payload: (evt.payload ?? {}) as Prisma.InputJsonValue,
      headers: storedHeaders(evt.headers),
      signatureValid: evt.signatureValid,
    });
    if (duplicate) {
      outcome.duplicates++;
      return;
    }
    try {
      if (!organizationId) {
        await this.logs.finish(log.id, 'ignored', 'No organization matched');
        outcome.ignored++;
        return;
      }
      const input = await map();
      if (!input) {
        await this.logs.finish(log.id, 'ignored', 'Payload has no name with email/phone');
        outcome.ignored++;
        return;
      }
      const lead = await this.intake.create(organizationId, input, {
        actor: null,
        activityType: 'form_submission',
        activityTitle: `${PROVIDER_LABEL[provider]} submission`,
        metadata: { webhookLogId: log.id, provider, ...extraMeta },
      });
      await this.logs.finish(log.id, 'processed');
      outcome.created++;
      outcome.leadIds.push(lead.id);
    } catch (e) {
      this.logger.error(`${provider} webhook ${evt.eventId} failed: ${(e as Error).message}`);
      await this.logs.finish(log.id, 'failed', (e as Error).message);
      outcome.failed++;
    }
  }
}

function emptyOutcome(): LeadWebhookOutcome {
  return { received: 0, created: 0, duplicates: 0, ignored: 0, failed: 0, leadIds: [] };
}

export { PROVIDER_SOURCE };
