import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import type { Db } from '../../common/prisma/prisma.types';
import { TransactionService } from '../../common/prisma/transaction.service';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import type { MessageRow } from '../comms/comms.repository';
import { MessagesRepository } from '../comms/comms.repository';
import { toMessageDto } from '../comms/comms.mapper';
import type { MessageResponseDto } from '../comms/dto/conversation.dto';
import { htmlToText } from '../comms/lib/html';
import { renderTemplate } from '../comms/lib/template-renderer';
import { TemplateContextService } from '../comms/template-context.service';
import { CommsThreadsService } from '../comms/threads.service';
import { ContactsRepository } from '../contacts/contacts.repository';
import { LeadsRepository } from '../leads/leads.repository';
import { QUEUE_NAMES } from '../queue/queue.constants';
import { QueueService } from '../queue/queue.service';
import type { SendEmailDto } from './dto/send-email.dto';
import { EmailProvider } from './email-provider';
import { EmailTemplatesRepository } from './email-templates.repository';
import { EmailTrackingService } from './email-tracking.service';
import { UnsubscribesRepository } from './email-hub.repository';
import { appendUnsubscribeFooter, injectTrackingPixel, rewriteLinksForClickTracking } from './lib/tracking';

/** Who an outbound message is attributed to. `userId` is null for system senders (campaigns, automations). */
export interface OutboundContext {
  organizationId: string;
  userId: string | null;
}

export interface QueueEmailInput {
  to: string;
  cc?: string[];
  subject?: string;
  html?: string;
  clientId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  templateId?: string | null;
  variables?: Record<string, unknown>;
  campaignId?: string | null;
}

export interface EmailJobData {
  organizationId: string;
  messageId: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    private readonly messages: MessagesRepository,
    private readonly templates: EmailTemplatesRepository,
    private readonly threads: CommsThreadsService,
    private readonly context: TemplateContextService,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly provider: EmailProvider,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
    private readonly config: ConfigService,
    private readonly tracking: EmailTrackingService,
    private readonly unsubscribes: UnsubscribesRepository,
  ) {}

  get fromAddress(): string {
    return this.config.get<string>('MAIL_FROM') ?? this.config.get<string>('SMTP_FROM') ?? 'Logisaar CRM <no-reply@logisaar.in>';
  }

  /** GET /comms/email/status: whether outbound email is configured, and with which provider, for the settings page. */
  status(): { provider: string; configured: boolean; fromAddress: string } {
    const choice = (this.config.get<string>('MAIL_PROVIDER') ?? 'smtp').toLowerCase();
    const configured =
      this.config.get<string>('NODE_ENV') === 'test'
        ? true
        : choice === 'resend'
          ? Boolean(this.config.get<string>('RESEND_API_KEY'))
          : choice === 'noop' || choice === 'json'
            ? true
            : Boolean(this.config.get<string>('SMTP_HOST'));
    return { provider: choice, configured, fromAddress: this.fromAddress };
  }

  /** POST /comms/email/send: persist the message as `queued`, then hand it to the email queue. */
  async send(user: RequestUser, dto: SendEmailDto): Promise<MessageResponseDto> {
    const orgId = user.organizationId;
    const message = await this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const queued = await this.queueEmail({ organizationId: orgId, userId: user.id }, dto, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'message', entityId: queued.id, after: queued }, db);
      return queued;
    });
    await this.dispatch(orgId, message.id);
    return toMessageDto(await this.messages.findOneOrFail(orgId, message.id));
  }

  /** Creates conversation + `queued` message. Call inside a transaction, then `dispatch()` after commit. */
  async queueEmail(ctx: OutboundContext, input: QueueEmailInput, db?: Db): Promise<MessageRow> {
    const orgId = ctx.organizationId;
    let { subject, html } = input;
    const template = input.templateId ? await this.templates.findOne(orgId, input.templateId, db) : null;
    if (input.templateId && !template) throw new BadRequestException({ message: 'templateId not found', details: { field: 'templateId' } });
    if (template || input.variables || /\{\{/.test(`${subject ?? ''}${html ?? ''}`)) {
      // Supplied text wins over the template, but placeholders in either are always rendered
      // (the web client sends the raw template text together with the templateId).
      const vars = await this.context.build(orgId, { clientId: input.clientId, contactId: input.contactId, leadId: input.leadId, userId: ctx.userId }, input.variables, db);
      const rawSubject = subject ?? template?.subject;
      const rawHtml = html ?? template?.bodyHtml;
      subject = rawSubject ? renderTemplate(rawSubject, vars) : rawSubject;
      html = rawHtml ? renderTemplate(rawHtml, vars, { html: true }) : rawHtml;
    }
    if (!subject || !html) throw new BadRequestException({ message: 'subject and html (or a templateId) are required' });

    const { row: thread } = await this.threads.resolveThread(
      orgId,
      { channel: 'email', participantAddress: input.to, clientId: input.clientId, leadId: input.leadId, contactId: input.contactId, subject },
      db,
    );
    return this.threads.appendMessage(
      orgId,
      thread.id,
      {
        channel: 'email',
        direction: 'outbound',
        status: 'queued',
        fromAddress: this.fromAddress,
        toAddress: input.to,
        cc: input.cc ?? [],
        subject,
        body: htmlToText(html),
        bodyHtml: html,
        emailTemplateId: template?.id ?? null,
        templateVariables: (input.variables ?? undefined) as Prisma.InputJsonValue | undefined,
        sentById: ctx.userId,
        campaignId: input.campaignId ?? null,
      },
      db,
    );
  }

  /** Enqueues delivery on the `email` queue; without Redis the message is delivered inline. */
  async dispatch(orgId: string, messageId: string): Promise<void> {
    const data: EmailJobData = { organizationId: orgId, messageId };
    const jobId = await this.queue.add(QUEUE_NAMES.email, 'send', data, { jobId: `email-${messageId}` });
    if (jobId === null) await this.deliver(data, true);
  }

  /**
   * Worker entry point. Updates the message to `sent` / `failed`. With `final=false` a failure is
   * re-thrown so BullMQ retries (the message stays `queued` with the last error recorded).
   */
  async deliver({ organizationId, messageId }: EmailJobData, final: boolean): Promise<void> {
    const message = await this.messages.findOne(organizationId, messageId);
    if (!message || message.status !== 'queued' || !message.toAddress) return;
    if (await this.unsubscribes.isUnsubscribed(organizationId, message.toAddress)) {
      await this.threads.updateStatus(organizationId, message, 'failed', { error: 'Recipient has unsubscribed' });
      return;
    }
    try {
      const html = this.withTracking(message.id, message.toAddress, organizationId, message.bodyHtml ?? message.body ?? '');
      const result = await this.provider.send({
        from: message.fromAddress ?? this.fromAddress,
        to: message.toAddress,
        cc: message.cc,
        subject: message.subject ?? '(no subject)',
        html,
        text: message.body ?? undefined,
      });
      await this.threads.updateStatus(organizationId, message, 'sent', { providerMessageId: result.providerMessageId });
    } catch (e) {
      const error = (e as Error).message;
      this.logger.warn(`Email ${messageId} failed${final ? '' : ' (will retry)'}: ${error}`);
      if (!final) {
        await this.messages.update(organizationId, messageId, { error });
        throw e;
      }
      if (this.looksLikeBounce(error)) await this.tracking.recordBounce(organizationId, messageId, message.toAddress);
      await this.threads.updateStatus(organizationId, message, 'failed', { error });
    }
  }

  /** Adds the open-tracking pixel, rewrites links for click tracking, and appends the one-click unsubscribe footer. Never mutates the stored message. */
  private withTracking(messageId: string, toAddress: string, orgId: string, html: string): string {
    if (!html) return html;
    const withLinks = rewriteLinksForClickTracking(html, (url) => this.tracking.clickUrl(messageId, url));
    const withFooter = appendUnsubscribeFooter(withLinks, this.tracking.unsubscribeUrl(orgId, toAddress));
    return injectTrackingPixel(withFooter, this.tracking.pixelUrl(messageId));
  }

  /** Heuristic: SMTP 5xx / "bounce" / "mailbox" errors are treated as a hard bounce for the auto-unsubscribe counter. */
  private looksLikeBounce(error: string): boolean {
    return /\b5\d\d\b|bounce|mailbox (unavailable|not found)|user unknown|does not exist/i.test(error);
  }

  private async assertRefs(orgId: string, dto: SendEmailDto, db: Db): Promise<void> {
    const checks: [string | undefined, () => Promise<boolean>, string][] = [
      [dto.clientId, () => this.clients.exists(orgId, dto.clientId as string, db), 'clientId'],
      [dto.contactId, () => this.contacts.exists(orgId, dto.contactId as string, db), 'contactId'],
      [dto.leadId, () => this.leads.exists(orgId, dto.leadId as string, db), 'leadId'],
    ];
    for (const [value, check, field] of checks) {
      if (value && !(await check())) throw new BadRequestException({ message: `${field} not found`, details: { field } });
    }
    if (!dto.clientId && !dto.contactId && !dto.leadId) {
      throw new BadRequestException({ message: 'One of clientId, contactId or leadId is required', details: { field: 'clientId' } });
    }
  }
}
