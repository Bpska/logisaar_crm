import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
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
import { toE164, toWaId } from '../comms/lib/phone';
import type { TemplateVars } from '../comms/lib/template-renderer';
import { lookupPath, stringifyValue } from '../comms/lib/template-renderer';
import { isWhatsappWindowOpen } from '../comms/lib/whatsapp-window';
import { TemplateContextService } from '../comms/template-context.service';
import { CommsThreadsService } from '../comms/threads.service';
import { ContactsRepository } from '../contacts/contacts.repository';
import type { OutboundContext } from '../email/email.service';
import { LeadsRepository } from '../leads/leads.repository';
import { QUEUE_NAMES } from '../queue/queue.constants';
import { QueueService } from '../queue/queue.service';
import type { SendWhatsappDto } from './dto/whatsapp-template.dto';
import { WhatsappCloudClient, WhatsappCloudError } from './whatsapp-cloud.client';
import { WhatsappCredentialsService } from './whatsapp-credentials.service';
import { WhatsappTemplatesRepository } from './whatsapp-templates.repository';

export interface QueueWhatsappInput {
  to: string;
  clientId?: string | null;
  leadId?: string | null;
  contactId?: string | null;
  templateName?: string | null;
  templateId?: string | null;
  language?: string | null;
  variables?: Record<string, unknown> | unknown[];
  text?: string | null;
  campaignId?: string | null;
}

export interface WhatsappJobData {
  organizationId: string;
  messageId: string;
  /** Template to send (name/language/params) — absent for free-form text. */
  template?: { name: string; language: string; params: string[] };
}

/**
 * Maps template placeholders `{{1}}..{{n}}` to values. Lookup order per position:
 * explicit array item / `"1"` key, then the variable's name (`variables[i]`) in the supplied
 * object, then the name resolved against the record context (`contact.firstName`).
 */
export function resolveTemplateParams(
  template: { variables: string[]; bodyText: string },
  provided: Record<string, unknown> | unknown[] | undefined,
  context: TemplateVars,
): { params: string[]; missing: string[] } {
  const count = Math.max(template.variables.length, ...[...template.bodyText.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])), 0);
  const params: string[] = [];
  const missing: string[] = [];
  for (let i = 1; i <= count; i++) {
    const name = template.variables[i - 1];
    const direct = Array.isArray(provided) ? provided[i - 1] : provided?.[String(i)];
    const byName = name ? (Array.isArray(provided) ? undefined : (provided?.[name] ?? lookupPath(provided ?? {}, name))) : undefined;
    const value = [direct, byName, name ? lookupPath(context, name) : undefined].find((v) => v !== undefined && v !== null && v !== '');
    const text = stringifyValue(value);
    if (!text) missing.push(`{{${i}}}${name ? ` (${name})` : ''}`);
    params.push(text);
  }
  return { params, missing };
}

export function fillPositional(bodyText: string, params: string[]): string {
  return bodyText.replace(/\{\{\s*(\d+)\s*\}\}/g, (_m, n: string) => params[Number(n) - 1] ?? '');
}

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(
    private readonly messages: MessagesRepository,
    private readonly templates: WhatsappTemplatesRepository,
    private readonly threads: CommsThreadsService,
    private readonly context: TemplateContextService,
    private readonly clients: ClientsRepository,
    private readonly contacts: ContactsRepository,
    private readonly leads: LeadsRepository,
    private readonly credentials: WhatsappCredentialsService,
    private readonly cloud: WhatsappCloudClient,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  /** POST /comms/whatsapp/send: template or free text, persisted as `queued` then sent by the worker. */
  async send(user: RequestUser, dto: SendWhatsappDto): Promise<MessageResponseDto> {
    const orgId = user.organizationId;
    const { message, job } = await this.tx.run(async (db) => {
      await this.assertRefs(orgId, dto, db);
      const queued = await this.queueWhatsapp({ organizationId: orgId, userId: user.id }, dto, db);
      await this.audit.record({ actor: user, action: 'create', entityType: 'message', entityId: queued.message.id, after: queued.message }, db);
      return { message: queued.message, job: queued.job };
    });
    await this.dispatch(job);
    return toMessageDto(await this.messages.findOneOrFail(orgId, message.id));
  }

  /** Creates conversation + `queued` message and returns the job payload to hand to `dispatch()`. */
  async queueWhatsapp(ctx: OutboundContext, input: QueueWhatsappInput, db?: Db): Promise<{ message: MessageRow; job: WhatsappJobData }> {
    const orgId = ctx.organizationId;
    const wantsTemplate = Boolean(input.templateName || input.templateId);
    if (wantsTemplate === Boolean(input.text)) {
      throw new BadRequestException({ message: 'Provide either a template (templateName/templateId) or text' });
    }
    const to = toE164(input.to);
    if (to.length < 9) throw new BadRequestException({ message: 'to is not a valid phone number', details: { field: 'to' } });
    await this.assertNotOptedOut(orgId, input, db);

    let body = input.text ?? '';
    let templateRow: Awaited<ReturnType<WhatsappTemplatesRepository['findOne']>> = null;
    let params: string[] = [];
    if (wantsTemplate) {
      templateRow = input.templateId
        ? await this.templates.findOne(orgId, input.templateId, db)
        : await this.templates.findFirst(orgId, { name: input.templateName as string, ...(input.language ? { language: input.language } : {}) }, db);
      if (!templateRow) throw new BadRequestException({ message: 'WhatsApp template not found', details: { field: 'templateName' } });
      if (templateRow.approvalStatus !== 'approved') {
        throw new BadRequestException({ message: `Template "${templateRow.name}" is ${templateRow.approvalStatus}; only approved templates can be sent`, details: { field: 'templateName' } });
      }
      const vars = await this.context.build(orgId, { clientId: input.clientId, contactId: input.contactId, leadId: input.leadId, userId: ctx.userId }, undefined, db);
      const resolved = resolveTemplateParams(templateRow, input.variables, vars);
      if (resolved.missing.length) {
        throw new BadRequestException({ message: `Missing values for template variables: ${resolved.missing.join(', ')}`, details: { field: 'variables', missing: resolved.missing } });
      }
      params = resolved.params;
      body = fillPositional(templateRow.bodyText, params);
    }

    const { row: thread } = await this.threads.resolveThread(orgId, { channel: 'whatsapp', participantAddress: to, clientId: input.clientId, leadId: input.leadId, contactId: input.contactId }, db);
    if (!wantsTemplate && !isWhatsappWindowOpen(thread.lastInboundAt)) {
      throw new ConflictException({
        message: 'The 24-hour WhatsApp session window is closed for this conversation (no inbound message in the last 24h); send an approved template instead.',
        details: { field: 'text', conversationId: thread.id },
      });
    }
    const message = await this.threads.appendMessage(
      orgId,
      thread.id,
      {
        channel: 'whatsapp',
        direction: 'outbound',
        status: 'queued',
        toAddress: to,
        body,
        whatsappTemplateId: templateRow?.id ?? null,
        templateVariables: templateRow ? (Object.fromEntries(params.map((p, i) => [String(i + 1), p])) as Prisma.InputJsonObject) : undefined,
        sentById: ctx.userId,
        campaignId: input.campaignId ?? null,
      },
      db,
    );
    return {
      message,
      job: { organizationId: orgId, messageId: message.id, ...(templateRow ? { template: { name: templateRow.name, language: templateRow.language, params } } : {}) },
    };
  }

  async dispatch(job: WhatsappJobData): Promise<void> {
    const jobId = await this.queue.add(QUEUE_NAMES.whatsapp, 'send', job, { jobId: `wa-${job.messageId}` });
    if (jobId === null) await this.deliver(job, true);
  }

  /** Worker entry point (see EmailService.deliver for the retry contract). */
  async deliver(job: WhatsappJobData, final: boolean): Promise<void> {
    const { organizationId: orgId, messageId } = job;
    const message = await this.messages.findOne(orgId, messageId);
    if (!message || message.status !== 'queued' || !message.toAddress) return;
    const creds = await this.credentials.resolve(orgId);
    if (!creds) {
      await this.threads.updateStatus(orgId, message, 'failed', { error: 'WhatsApp is not configured for this organization' });
      return;
    }
    const to = toWaId(message.toAddress);
    const payload: Record<string, unknown> = job.template
      ? {
          to,
          type: 'template',
          template: {
            name: job.template.name,
            language: { code: job.template.language },
            components: job.template.params.length ? [{ type: 'body', parameters: job.template.params.map((text) => ({ type: 'text', text })) }] : [],
          },
        }
      : { to, type: 'text', text: { preview_url: false, body: message.body ?? '' } };
    try {
      const { wamid } = await this.cloud.sendMessage(creds, payload);
      await this.threads.updateStatus(orgId, message, 'sent', { providerMessageId: wamid });
    } catch (e) {
      const error = (e as Error).message;
      const retryable = e instanceof WhatsappCloudError ? e.retryable : true;
      this.logger.warn(`WhatsApp ${messageId} failed${final || !retryable ? '' : ' (will retry)'}: ${error}`);
      if (!final && retryable) {
        await this.messages.update(orgId, messageId, { error });
        throw e;
      }
      await this.threads.updateStatus(orgId, message, 'failed', { error });
    }
  }

  /** Blocks sends to a contact/lead that has opted out (manually, or by replying STOP). */
  private async assertNotOptedOut(orgId: string, input: Pick<QueueWhatsappInput, 'contactId' | 'leadId'>, db?: Db): Promise<void> {
    const [contact, lead] = await Promise.all([
      input.contactId ? this.contacts.findOne(orgId, input.contactId, db) : null,
      input.leadId ? this.leads.findOne(orgId, input.leadId, db) : null,
    ]);
    if (contact?.optedOutAt || lead?.optedOutAt) {
      throw new ForbiddenException({ message: 'This recipient has opted out of WhatsApp messages', details: { field: contact?.optedOutAt ? 'contactId' : 'leadId' } });
    }
  }

  private async assertRefs(orgId: string, dto: SendWhatsappDto, db: Db): Promise<void> {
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
