import { createHmac, timingSafeEqual } from 'node:crypto';

/** `sha256=<hex hmac of the raw body>` as sent by Meta in X-Hub-Signature-256. */
export function computeMetaSignature(rawBody: Buffer | string, appSecret: string): string {
  return `sha256=${createHmac('sha256', appSecret).update(rawBody).digest('hex')}`;
}

/** Constant-time check of X-Hub-Signature-256 against the exact bytes received. */
export function verifyMetaSignature(rawBody: Buffer | string | undefined, header: string | undefined, appSecret: string | undefined): boolean {
  if (!rawBody || !header || !appSecret) return false;
  const match = /^sha256=([0-9a-f]{64})$/i.exec(header.trim());
  if (!match?.[1]) return false;
  const expected = Buffer.from(createHmac('sha256', appSecret).update(rawBody).digest('hex'), 'hex');
  const given = Buffer.from(match[1], 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export type WhatsappDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed';

export interface WhatsappStatusEvent {
  kind: 'status';
  /** Idempotency key stored in webhooks_log (unique with the provider). */
  eventId: string;
  phoneNumberId: string | null;
  wamid: string;
  status: WhatsappDeliveryStatus;
  timestamp: Date;
  error: string | null;
  raw: unknown;
}

export interface WhatsappInboundEvent {
  kind: 'message';
  eventId: string;
  phoneNumberId: string | null;
  displayPhoneNumber: string | null;
  wamid: string;
  from: string;
  profileName: string | null;
  type: string;
  text: string;
  timestamp: Date;
  raw: unknown;
}

export type WhatsappWebhookEvent = WhatsappStatusEvent | WhatsappInboundEvent;

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const asArray = (v: unknown): Dict[] => (Array.isArray(v) ? v.filter(isDict) : []);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const toDate = (v: unknown): Date => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
};

const STATUSES = new Set<WhatsappDeliveryStatus>(['sent', 'delivered', 'read', 'failed']);

function messageText(m: Dict): string {
  const type = str(m.type) ?? 'unknown';
  const text = isDict(m.text) ? str(m.text.body) : null;
  if (type === 'text' && text) return text;
  if (type === 'button' && isDict(m.button)) return str(m.button.text) ?? '[button]';
  if (type === 'interactive' && isDict(m.interactive)) {
    const reply = isDict(m.interactive.button_reply) ? m.interactive.button_reply : isDict(m.interactive.list_reply) ? m.interactive.list_reply : null;
    return (reply && str(reply.title)) ?? '[interactive]';
  }
  const media = m[type];
  const caption = isDict(media) ? str(media.caption) : null;
  return caption ? `[${type}] ${caption}` : `[${type}]`;
}

/** Flattens a Meta webhook payload into independently idempotent events. */
export function extractWebhookEvents(payload: unknown): WhatsappWebhookEvent[] {
  const events: WhatsappWebhookEvent[] = [];
  if (!isDict(payload)) return events;
  for (const entry of asArray(payload.entry)) {
    for (const change of asArray(entry.changes)) {
      const value = isDict(change.value) ? change.value : null;
      if (!value) continue;
      const metadata = isDict(value.metadata) ? value.metadata : {};
      const phoneNumberId = str(metadata.phone_number_id);
      const profiles = new Map(asArray(value.contacts).map((c) => [str(c.wa_id) ?? '', isDict(c.profile) ? str(c.profile.name) : null]));

      for (const m of asArray(value.messages)) {
        const wamid = str(m.id);
        const from = str(m.from);
        if (!wamid || !from) continue;
        events.push({
          kind: 'message',
          eventId: wamid,
          phoneNumberId,
          displayPhoneNumber: str(metadata.display_phone_number),
          wamid,
          from,
          profileName: profiles.get(from) ?? null,
          type: str(m.type) ?? 'unknown',
          text: messageText(m),
          timestamp: toDate(m.timestamp),
          raw: m,
        });
      }
      for (const s of asArray(value.statuses)) {
        const wamid = str(s.id);
        const status = str(s.status) as WhatsappDeliveryStatus | null;
        if (!wamid || !status || !STATUSES.has(status)) continue;
        const err = asArray(s.errors)[0];
        events.push({
          kind: 'status',
          eventId: `${wamid}:${status}`,
          phoneNumberId,
          wamid,
          status,
          timestamp: toDate(s.timestamp),
          error: err ? (str(err.message) ?? str(err.title) ?? `Error ${String(err.code ?? '')}`.trim()) : null,
          raw: s,
        });
      }
    }
  }
  return events;
}
