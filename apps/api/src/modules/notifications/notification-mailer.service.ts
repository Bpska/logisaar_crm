import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailProvider } from '../email/email-provider';

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Internal (staff-facing) notification email: immediate alerts and daily/weekly digests. Uses the
 * transactional `EmailProvider` directly, like password-reset mail, rather than `EmailService`,
 * which threads outbound mail into the client comms inbox (wrong place for internal alerts) and
 * whose module depends on modules that import NotificationsModule (import cycle).
 */
@Injectable()
export class NotificationMailerService {
  private readonly logger = new Logger(NotificationMailerService.name);

  constructor(
    private readonly email: EmailProvider,
    private readonly config: ConfigService,
  ) {}

  get webUrl(): string {
    return (this.config.get<string>('WEB_APP_URL') ?? this.config.get<string>('WEB_URL') ?? 'http://localhost:5173').replace(/\/$/, '');
  }

  private get from(): string {
    return this.config.get<string>('MAIL_FROM') ?? this.config.get<string>('SMTP_FROM') ?? 'Logisaar CRM <no-reply@logisaar.in>';
  }

  /** Never throws: a failed alert email must not fail the action that raised the notification. */
  async sendImmediate(to: { email: string; name: string }, n: { title: string; body: string | null; link: string | null }): Promise<boolean> {
    const href = `${this.webUrl}${n.link ?? '/'}`;
    try {
      await this.email.send({
        from: this.from,
        to: to.email,
        subject: n.title,
        html: `<p>Hi ${escapeHtml(to.name)},</p><p><strong>${escapeHtml(n.title)}</strong></p>${n.body ? `<p>${escapeHtml(n.body)}</p>` : ''}<p><a href="${escapeHtml(href)}">Open in Logisaar CRM</a></p><p style="color:#666;font-size:12px"><a href="${escapeHtml(this.webUrl)}/settings/notifications">Notification preferences</a></p>`,
        text: `${n.title}\n${n.body ?? ''}\n${href}`,
      });
      return true;
    } catch (e) {
      this.logger.error(`Notification email failed: ${(e as Error).message}`);
      return false;
    }
  }

  /** Throws on failure so the digest job leaves the items un-digested for the next run. */
  async sendDigest(to: { email: string }, mail: { subject: string; html: string; text: string }): Promise<void> {
    await this.email.send({ from: this.from, to: to.email, subject: mail.subject, html: mail.html, text: mail.text });
  }
}
