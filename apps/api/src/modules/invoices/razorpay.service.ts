import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Razorpay from 'razorpay';

interface RazorpayClient {
  paymentLink: {
    create(input: Record<string, unknown>): Promise<{ id: string; short_url: string }>;
  };
}

export interface CreatePaymentLinkInput {
  amount: string; // INR decimal string
  description: string;
  referenceId: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  callbackUrl?: string;
}

export interface PaymentLinkResult {
  id: string;
  shortUrl: string;
}

/**
 * Thin wrapper over the `razorpay` SDK, driven entirely by RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.
 * Never throws at boot when the keys are absent — every call throws a clear 400 instead.
 */
@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);

  constructor(private readonly config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('RAZORPAY_KEY_ID') && this.config.get<string>('RAZORPAY_KEY_SECRET'));
  }

  webhookSecret(): string | undefined {
    return this.config.get<string>('RAZORPAY_WEBHOOK_SECRET') || undefined;
  }

  private client(): RazorpayClient {
    const key_id = this.config.get<string>('RAZORPAY_KEY_ID');
    const key_secret = this.config.get<string>('RAZORPAY_KEY_SECRET');
    if (!key_id || !key_secret) {
      throw new BadRequestException({ message: 'Razorpay is not configured (set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET)' });
    }
    return new Razorpay({ key_id, key_secret }) as unknown as RazorpayClient;
  }

  async createPaymentLink(input: CreatePaymentLinkInput): Promise<PaymentLinkResult> {
    const paise = Math.round(Number(input.amount) * 100);
    try {
      const link = await this.client().paymentLink.create({
        amount: paise,
        currency: 'INR',
        description: input.description,
        reference_id: input.referenceId,
        customer: {
          name: input.customerName,
          email: input.customerEmail,
          contact: input.customerPhone,
        },
        notify: { sms: Boolean(input.customerPhone), email: Boolean(input.customerEmail) },
        callback_url: input.callbackUrl,
        callback_method: input.callbackUrl ? 'get' : undefined,
      });
      return { id: link.id, shortUrl: link.short_url };
    } catch (e) {
      this.logger.error(`Razorpay payment link creation failed: ${(e as Error).message}`);
      throw new BadRequestException({ message: 'Razorpay rejected the payment link request', details: { reason: (e as Error).message } });
    }
  }
}
