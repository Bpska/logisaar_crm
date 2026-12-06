import { computeRazorpaySignature, parseRazorpayEvent, verifyRazorpaySignature } from './razorpay-webhook';

describe('verifyRazorpaySignature', () => {
  const secret = 'whsec_test_123';
  const body = JSON.stringify({ event: 'payment.captured' });

  it('accepts the HMAC-SHA256 of the exact raw bytes', () => {
    const sig = computeRazorpaySignature(body, secret);
    expect(verifyRazorpaySignature(body, sig, secret)).toBe(true);
  });

  it('rejects a tampered body', () => {
    const sig = computeRazorpaySignature(body, secret);
    expect(verifyRazorpaySignature(body + ' ', sig, secret)).toBe(false);
  });

  it('rejects the wrong secret', () => {
    const sig = computeRazorpaySignature(body, 'wrong-secret');
    expect(verifyRazorpaySignature(body, sig, secret)).toBe(false);
  });

  it('rejects a malformed (non-hex) header instead of throwing', () => {
    expect(verifyRazorpaySignature(body, 'not-hex-at-all', secret)).toBe(false);
  });

  it('rejects when the body, header or secret is missing', () => {
    expect(verifyRazorpaySignature(undefined, 'abc', secret)).toBe(false);
    expect(verifyRazorpaySignature(body, undefined, secret)).toBe(false);
    expect(verifyRazorpaySignature(body, 'abc', undefined)).toBe(false);
  });
});

describe('parseRazorpayEvent', () => {
  it('extracts a payment.captured event, preferring the header event id', () => {
    const payload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_123', order_id: 'order_1', amount: 150000 } } } };
    const parsed = parseRazorpayEvent(payload, 'evt_abc');
    expect(parsed).toMatchObject({ event: 'payment.captured', eventId: 'evt_abc', paymentId: 'pay_123', orderId: 'order_1', amount: 1500 });
  });

  it('falls back to event:paymentId when there is no header event id', () => {
    const payload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_123', amount: 100 } } } };
    const parsed = parseRazorpayEvent(payload, null);
    expect(parsed?.eventId).toBe('payment.captured:pay_123');
  });

  it('extracts a payment_link.paid event', () => {
    const payload = { event: 'payment_link.paid', payload: { payment_link: { entity: { id: 'plink_1', amount_paid: 50000 } } } };
    const parsed = parseRazorpayEvent(payload, null);
    expect(parsed).toMatchObject({ event: 'payment_link.paid', paymentLinkId: 'plink_1', amount: 500 });
  });

  it('returns null for a payload with no event field', () => {
    expect(parseRazorpayEvent({ foo: 'bar' }, null)).toBeNull();
    expect(parseRazorpayEvent(null, null)).toBeNull();
  });
});
