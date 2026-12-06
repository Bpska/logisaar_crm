import { UnauthorizedException } from '@nestjs/common';
import type { TransactionService } from '../../common/prisma/transaction.service';
import { computeRazorpaySignature } from './lib/razorpay-webhook';
import type { InvoicesService } from './invoices.service';
import type { RazorpayWebhookRepository } from './razorpay-webhook.repository';
import { RazorpayWebhookService } from './razorpay-webhook.service';
import type { RazorpayService } from './razorpay.service';

const SECRET = 'whsec_test';
const ORG = '11111111-1111-4111-8111-111111111111';
const INVOICE_ID = '22222222-2222-4222-8222-222222222222';

function paidEventPayload(paymentLinkId = 'plink_1', paymentId = 'pay_1', amountPaise = 150000) {
  return {
    event: 'payment_link.paid',
    payload: {
      payment: { entity: { id: paymentId, amount: amountPaise } },
      payment_link: { entity: { id: paymentLinkId, amount_paid: amountPaise } },
    },
  };
}

function setup() {
  const logs = {
    begin: jest.fn().mockResolvedValue({ log: { id: 'log-1' }, duplicate: false }),
    finish: jest.fn().mockResolvedValue(undefined),
    organizationByPaymentLinkId: jest.fn().mockResolvedValue(ORG),
    organizationByOrderId: jest.fn().mockResolvedValue(null),
    invoiceByPaymentLinkId: jest.fn().mockResolvedValue({ id: INVOICE_ID }),
    invoiceByOrderId: jest.fn().mockResolvedValue(null),
  };
  const invoices = { recordProviderPayment: jest.fn().mockResolvedValue({ recorded: true }) };
  const razorpay = { webhookSecret: () => SECRET };
  const tx = { run: jest.fn((fn: (db: unknown) => unknown) => fn({})) };
  const service = new RazorpayWebhookService(
    logs as unknown as RazorpayWebhookRepository,
    invoices as unknown as InvoicesService,
    razorpay as unknown as RazorpayService,
    tx as unknown as TransactionService,
  );
  return { service, logs, invoices };
}

const sign = (payload: unknown) => {
  const raw = Buffer.from(JSON.stringify(payload));
  return { raw, sig: computeRazorpaySignature(raw, SECRET) };
};

describe('RazorpayWebhookService.handle', () => {
  it('rejects a bad or missing signature without touching the database', async () => {
    const { service, logs } = setup();
    const payload = paidEventPayload();
    const { raw } = sign(payload);
    await expect(service.handle(raw, computeRazorpaySignature(raw, 'wrong'), payload, null)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.handle(raw, undefined, payload, null)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(logs.begin).not.toHaveBeenCalled();
  });

  it('records a payment for payment_link.paid and marks the log processed', async () => {
    const { service, logs, invoices } = setup();
    const payload = paidEventPayload('plink_1', 'pay_1', 150000);
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload, 'evt_1');
    expect(out).toEqual({ received: true, result: 'processed' });
    expect(logs.begin).toHaveBeenCalledWith(expect.objectContaining({ organizationId: ORG, eventId: 'evt_1', eventType: 'payment_link.paid', signatureValid: true }));
    expect(invoices.recordProviderPayment).toHaveBeenCalledWith(ORG, INVOICE_ID, expect.objectContaining({ amount: '1500.00', method: 'razorpay', providerPaymentId: 'pay_1' }), expect.anything());
    expect(logs.finish).toHaveBeenCalledWith('log-1', 'processed');
  });

  it('is idempotent: a duplicate event id is a no-op that still acknowledges', async () => {
    const { service, logs, invoices } = setup();
    logs.begin.mockResolvedValue({ log: { id: 'log-1' }, duplicate: true });
    const payload = paidEventPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload, 'evt_1');
    expect(out).toEqual({ received: true, result: 'duplicate' });
    expect(invoices.recordProviderPayment).not.toHaveBeenCalled();
    expect(logs.finish).not.toHaveBeenCalled();
  });

  it('is idempotent at the payment level too: recordProviderPayment reporting recorded=false still finishes as ignored', async () => {
    const { service, logs, invoices } = setup();
    invoices.recordProviderPayment.mockResolvedValue({ recorded: false });
    const payload = paidEventPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload, 'evt_1');
    expect(out.result).toBe('ignored');
    expect(logs.finish).toHaveBeenCalledWith('log-1', 'ignored');
  });

  it('ignores events for an invoice it cannot resolve (no tenant / no matching payment link)', async () => {
    const { service, logs, invoices } = setup();
    logs.organizationByPaymentLinkId.mockResolvedValue(null);
    const payload = paidEventPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload, 'evt_1');
    expect(out.result).toBe('ignored');
    expect(invoices.recordProviderPayment).not.toHaveBeenCalled();
    expect(logs.begin).toHaveBeenCalledWith(expect.objectContaining({ organizationId: null }));
  });

  it('ignores events it does not care about (e.g. order.paid)', async () => {
    const { service, invoices } = setup();
    const payload = { event: 'order.paid', payload: {} };
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload, 'evt_2');
    expect(out.result).toBe('ignored');
    expect(invoices.recordProviderPayment).not.toHaveBeenCalled();
  });

  it('acknowledges processing errors, marking the log failed so a redelivery retries', async () => {
    const { service, logs, invoices } = setup();
    invoices.recordProviderPayment.mockRejectedValue(new Error('db down'));
    const payload = paidEventPayload();
    const { raw, sig } = sign(payload);
    const out = await service.handle(raw, sig, payload, 'evt_1');
    expect(out.result).toBe('failed');
    expect(logs.finish).toHaveBeenCalledWith('log-1', 'failed', 'db down');
  });
});
