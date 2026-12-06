import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface OutboundEmail {
  from: string;
  to: string;
  cc?: string[];
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
  /** Files attached to the message (scheduled reports send their CSV/PDF this way). */
  attachments?: EmailAttachment[];
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentType: string;
}

export interface EmailSendResult {
  providerMessageId: string;
}

/** Transport abstraction. Pick the driver with MAIL_PROVIDER = smtp | resend | noop (tests use jsonTransport). */
export abstract class EmailProvider {
  abstract readonly name: string;
  abstract send(message: OutboundEmail): Promise<EmailSendResult>;
}

/** Nodemailer over SMTP (SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS). */
export class NodemailerSmtpProvider extends EmailProvider {
  readonly name = 'smtp';
  private readonly transporter: Transporter;

  constructor(opts: { host: string; port: number; user?: string; pass?: string }) {
    super();
    this.transporter = createTransport({
      host: opts.host,
      port: opts.port,
      secure: opts.port === 465,
      auth: opts.user ? { user: opts.user, pass: opts.pass ?? '' } : undefined,
    });
  }

  async send(m: OutboundEmail): Promise<EmailSendResult> {
    const info = (await this.transporter.sendMail({
      from: m.from,
      to: m.to,
      cc: m.cc?.length ? m.cc : undefined,
      subject: m.subject,
      html: m.html,
      text: m.text,
      replyTo: m.replyTo,
      attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    })) as { messageId: string };
    return { providerMessageId: info.messageId };
  }
}

/** Nodemailer `jsonTransport`: serialises the message instead of sending (tests, local smoke runs). */
export class JsonTransportEmailProvider extends EmailProvider {
  readonly name = 'json';
  private readonly transporter = createTransport({ jsonTransport: true });
  readonly sent: OutboundEmail[] = [];

  async send(m: OutboundEmail): Promise<EmailSendResult> {
    const info = (await this.transporter.sendMail({
      from: m.from,
      to: m.to,
      cc: m.cc,
      subject: m.subject,
      html: m.html,
      text: m.text,
      attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    })) as { messageId: string };
    this.sent.push(m);
    return { providerMessageId: info.messageId };
  }
}

/** Resend HTTP API (RESEND_API_KEY). */
export class ResendEmailProvider extends EmailProvider {
  readonly name = 'resend';

  constructor(private readonly apiKey: string) {
    super();
  }

  async send(m: OutboundEmail): Promise<EmailSendResult> {
    if (!this.apiKey) throw new Error('RESEND_API_KEY is not configured');
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: m.from,
        to: [m.to],
        cc: m.cc?.length ? m.cc : undefined,
        subject: m.subject,
        html: m.html,
        text: m.text,
        reply_to: m.replyTo,
        attachments: m.attachments?.length ? m.attachments.map((a) => ({ filename: a.filename, content: a.content.toString('base64'), content_type: a.contentType })) : undefined,
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok || !body.id) throw new Error(`Resend error ${res.status}: ${body.message ?? 'unknown error'}`);
    return { providerMessageId: body.id };
  }
}

/** Accepts and drops everything (MAIL_PROVIDER=noop). */
export class NoopEmailProvider extends EmailProvider {
  readonly name = 'noop';
  private readonly logger = new Logger('NoopEmailProvider');

  send(m: OutboundEmail): Promise<EmailSendResult> {
    this.logger.debug(`noop email to ${m.to}: ${m.subject}`);
    return Promise.resolve({ providerMessageId: `noop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` });
  }
}

export function createEmailProvider(config: ConfigService): EmailProvider {
  if (config.get<string>('NODE_ENV') === 'test') return new JsonTransportEmailProvider();
  const choice = (config.get<string>('MAIL_PROVIDER') ?? 'smtp').toLowerCase();
  switch (choice) {
    case 'resend':
      return new ResendEmailProvider(config.get<string>('RESEND_API_KEY') ?? '');
    case 'noop':
      return new NoopEmailProvider();
    case 'json':
      return new JsonTransportEmailProvider();
    default:
      return new NodemailerSmtpProvider({
        host: config.get<string>('SMTP_HOST') ?? 'localhost',
        port: Number(config.get<string>('SMTP_PORT') ?? 1025),
        user: config.get<string>('SMTP_USER') || undefined,
        pass: config.get<string>('SMTP_PASS') || undefined,
      });
  }
}
