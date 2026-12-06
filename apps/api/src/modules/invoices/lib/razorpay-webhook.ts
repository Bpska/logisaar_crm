import { createHmac, timingSafeEqual } from 'node:crypto';

/** Hex HMAC-SHA256 of the raw body, as Razorpay sends in `X-Razorpay-Signature`. */
export function computeRazorpaySignature(rawBody: Buffer | string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

/** Constant-time check of `X-Razorpay-Signature` against the exact raw bytes received. */
export function verifyRazorpaySignature(rawBody: Buffer | string | undefined, header: string | undefined, secret: string | undefined): boolean {
  if (!rawBody || !header || !secret) return false;
  const trimmed = header.trim();
  if (!/^[0-9a-f]{64}$/i.test(trimmed)) return false;
  const expected = Buffer.from(computeRazorpaySignature(rawBody, secret), 'hex');
  const given = Buffer.from(trimmed, 'hex');
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export interface RazorpayPaymentEvent {
  event: string;
  eventId: string;
  paymentId: string | null;
  orderId: string | null;
  paymentLinkId: string | null;
  amount: number | null;
  raw: unknown;
}

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);

/**
 * Extracts the one event in a Razorpay webhook payload (one event per delivery, unlike Meta's batches).
 * `eventId` prefers the `x-razorpay-event-id` header (always present on live webhooks) and falls back to
 * `event:paymentId` so tests / sandboxes without that header still get a stable idempotency key.
 */
export function parseRazorpayEvent(payload: unknown, headerEventId: string | null): RazorpayPaymentEvent | null {
  if (!isDict(payload)) return null;
  const event = str(payload.event);
  if (!event) return null;
  const entityPayload = isDict(payload.payload) ? payload.payload : {};
  const payment = isDict(entityPayload.payment) && isDict(entityPayload.payment.entity) ? entityPayload.payment.entity : null;
  const paymentLink = isDict(entityPayload.payment_link) && isDict(entityPayload.payment_link.entity) ? entityPayload.payment_link.entity : null;
  const order = isDict(entityPayload.order) && isDict(entityPayload.order.entity) ? entityPayload.order.entity : null;

  const paymentId = payment ? str(payment.id) : null;
  const orderId = (payment ? str(payment.order_id) : null) ?? (order ? str(order.id) : null);
  const paymentLinkId = paymentLink ? str(paymentLink.id) : (payment ? str(payment.notes && isDict(payment.notes) ? payment.notes.payment_link_id : null) : null);
  const amountPaise = payment ? num(payment.amount) : paymentLink ? num(paymentLink.amount_paid) : null;

  return {
    event,
    eventId: headerEventId ?? `${event}:${paymentId ?? paymentLinkId ?? orderId ?? 'unknown'}`,
    paymentId,
    orderId,
    paymentLinkId,
    amount: amountPaise !== null ? amountPaise / 100 : null,
    raw: payload,
  };
}
