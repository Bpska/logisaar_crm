import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Permission } from '@logisaar/shared-types';
import type { AiThreadMessage } from '../../common/ai/ai-provider';
import { hasPermission } from '../../common/guards/permissions.guard';
import { leadScope, projectScope } from '../../common/scope/record-scope';
import type { RequestUser } from '../../common/types/request-user';
import { ClientsRepository } from '../clients/clients.repository';
import { ConversationsRepository } from '../comms/comms.repository';
import { DealsRepository } from '../deals/deals.repository';
import { InvoicesRepository } from '../invoices/invoices.repository';
import { LeadActivitiesRepository, LeadsRepository } from '../leads/leads.repository';
import { ProjectsRepository } from '../projects/projects.repository';
import { ProposalsRepository } from '../proposals/proposals.repository';
import type { TaskResponseDto } from '../tasks/dto/task.dto';
import { TasksService } from '../tasks/tasks.service';
import { AiAssistantService } from './ai-assistant.service';
import type {
  AiDraftReplyResponseDto,
  AiDraftResponseDto,
  AiExtractTasksResponseDto,
  AiLeadScoreSuggestionDto,
  AiNextActionResponseDto,
  ApplyExtractedTasksDto,
  DraftProposalTextDto,
  DraftReplyDto,
  ExtractTasksDto,
  NextActionParamsDto,
  SummarizeClientDto,
} from './dto/ai.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const THREAD_MESSAGES = 10;
const OPEN_INVOICE_STATUSES = ['sent', 'partially_paid', 'overdue'] as const;

/**
 * AI assistant endpoints (module 13). Each method gathers tenant- and record-scoped context, calls
 * the provider through `AiAssistantService` (which logs to ai_call_logs) and returns a DRAFT or
 * SUGGESTION. Nothing here sends an email/WhatsApp or writes business data, except
 * `applyExtractedTasks`, which is the explicit human-approval step and goes through TasksService.
 */
@Injectable()
export class AiFeaturesService {
  constructor(
    private readonly ai: AiAssistantService,
    private readonly clients: ClientsRepository,
    private readonly conversations: ConversationsRepository,
    private readonly deals: DealsRepository,
    private readonly invoices: InvoicesRepository,
    private readonly leads: LeadsRepository,
    private readonly leadActivities: LeadActivitiesRepository,
    private readonly projects: ProjectsRepository,
    private readonly proposals: ProposalsRepository,
    private readonly tasks: TasksService,
  ) {}

  async summarizeClient(user: RequestUser, clientId: string, dto: SummarizeClientDto): Promise<AiDraftResponseDto> {
    const org = user.organizationId;
    const days = dto.days ?? 90;
    const since = new Date(Date.now() - days * DAY_MS);
    const client = await this.clients.findOneOrFail(org, clientId);
    const [projects, invoices, conversations, deals] = await Promise.all([
      this.projects.findMany(org, { where: { clientId }, orderBy: { updatedAt: 'desc' }, take: 10 }),
      this.invoices.findMany(org, { where: { clientId, status: { in: [...OPEN_INVOICE_STATUSES] } }, orderBy: { dueDate: 'asc' }, take: 20 }),
      this.conversations.findMany(org, { where: { clientId, lastMessageAt: { gte: since } }, orderBy: { lastMessageAt: 'desc' }, take: 5 }),
      this.deals.findMany(org, { where: { clientId, status: 'open' }, orderBy: { updatedAt: 'desc' }, take: 5 }),
    ]);

    const facts: string[] = [
      `Status: ${client.status}; health score ${client.healthScore}/100${client.accountManager ? `; account manager ${client.accountManager.name}` : ''}.`,
    ];
    for (const p of projects) facts.push(`Project "${p.name}" is ${p.status.replace(/_/g, ' ')} at ${p.progressPercent}% (risk: ${p.riskLevel}).`);
    if (invoices.length) {
      const due = invoices.reduce((sum, i) => sum + Number(i.balanceDue), 0);
      const overdue = invoices.filter((i) => i.status === 'overdue').length;
      facts.push(`${invoices.length} open invoice(s), INR ${due.toFixed(2)} outstanding${overdue ? `, ${overdue} overdue` : ''}.`);
    } else {
      facts.push('No outstanding invoices.');
    }
    for (const d of deals) facts.push(`Open deal "${d.title}" worth INR ${d.valueInr.toFixed(2)} in stage ${d.stage.name}.`);
    for (const c of conversations) {
      const last = c.messages[0];
      facts.push(`${c.channel} conversation${c.subject ? ` "${c.subject}"` : ''}: last message ${last ? `${last.direction} on ${(last.sentAt ?? last.createdAt).toISOString().slice(0, 10)}` : 'n/a'}.`);
    }
    if (!conversations.length) facts.push(`No conversations in the last ${days} days.`);

    const res = await this.ai.summarizeClient(this.ctx(user, 'client', clientId), { clientName: client.name, facts });
    return { callLogId: res.callLogId, provider: res.provider, model: res.model, draft: res.output };
  }

  async draftReply(user: RequestUser, dto: DraftReplyDto): Promise<AiDraftReplyResponseDto> {
    const conv = await this.conversations.findOneOrFail(user.organizationId, dto.conversationId);
    // CONVERSATION_INCLUDE loads messages newest first; the provider wants oldest first.
    const recent = conv.messages.slice(0, THREAD_MESSAGES).reverse();
    const thread: AiThreadMessage[] = recent
      .filter((m) => (m.body ?? '').trim().length > 0)
      .map((m) => ({ direction: m.direction === 'inbound' ? 'inbound' : 'outbound', body: (m.body ?? '').slice(0, 2000), at: m.createdAt.toISOString() }));
    const lastInbound = [...thread].reverse().find((m) => m.direction === 'inbound');
    const recipientName = conv.contact ? conv.contact.firstName : (conv.lead?.name ?? conv.client?.name ?? undefined);
    const tone = dto.tone ?? 'friendly';
    const res = await this.ai.draftReply(this.ctx(user, 'conversation', conv.id), {
      context: conv.subject ?? conv.client?.name ?? conv.lead?.name ?? '',
      incomingMessage: lastInbound?.body ?? '',
      channel: conv.channel,
      tone,
      thread,
      recipientName,
    });
    return { callLogId: res.callLogId, provider: res.provider, model: res.model, draft: res.output, conversationId: conv.id, channel: conv.channel, tone };
  }

  async draftProposalText(user: RequestUser, dto: DraftProposalTextDto): Promise<AiDraftResponseDto> {
    const org = user.organizationId;
    if (!!dto.proposalId === !!dto.dealId) {
      throw new BadRequestException({ message: 'Provide exactly one of proposalId or dealId', details: { fields: ['proposalId', 'dealId'] } });
    }
    if (dto.proposalId) {
      const p = await this.proposals.findOneOrFail(org, dto.proposalId);
      const res = await this.ai.generateProposalText(this.ctx(user, 'proposal', p.id), {
        clientName: p.client?.name ?? p.lead?.companyName ?? p.lead?.name ?? 'there',
        serviceNames: p.items.map((i) => i.description),
        title: p.title,
        total: p.total.toFixed(2),
        notes: dto.notes ?? p.notes ?? undefined,
      });
      return { callLogId: res.callLogId, provider: res.provider, model: res.model, draft: res.output };
    }
    this.require(user, 'deals:read');
    const d = await this.deals.findOneOrFail(org, dto.dealId!);
    const res = await this.ai.generateProposalText(this.ctx(user, 'deal', d.id), {
      clientName: d.client?.name ?? d.company?.name ?? d.lead?.name ?? 'there',
      serviceNames: d.serviceType ? [d.serviceType.replace(/_/g, ' ')] : [],
      title: d.title,
      total: d.valueInr.gt(0) ? d.valueInr.toFixed(2) : undefined,
      notes: dto.notes,
    });
    return { callLogId: res.callLogId, provider: res.provider, model: res.model, draft: res.output };
  }

  async scoreLead(user: RequestUser, leadId: string): Promise<AiLeadScoreSuggestionDto> {
    const org = user.organizationId;
    const lead = await this.leads.findOneOrFail(org, leadId, undefined, leadScope(user));
    const activityCount = await this.leadActivities.count(org, { leadId });
    const res = await this.ai.scoreLead(this.ctx(user, 'lead', lead.id), {
      source: lead.source,
      serviceInterest: lead.serviceInterest.length ? lead.serviceInterest.join(', ') : undefined,
      budgetKnown: lead.estimatedValue !== null && lead.estimatedValue.gt(0),
      activityCount,
      status: lead.status,
      hasEmail: !!lead.email,
      hasPhone: !!(lead.phone ?? lead.whatsappNumber),
    });
    const suggested = res.output.score;
    // Suggestion only: leads.score is untouched. A human applies it via PATCH /leads/:id { score }.
    return {
      callLogId: res.callLogId,
      provider: res.provider,
      model: res.model,
      leadId: lead.id,
      currentScore: lead.score,
      suggestedScore: suggested,
      rationale: res.output.rationale,
      apply: { method: 'PATCH', path: `/leads/${lead.id}`, body: { score: suggested } },
    };
  }

  async nextBestAction(user: RequestUser, params: NextActionParamsDto): Promise<AiNextActionResponseDto> {
    const org = user.organizationId;
    const { entityType, entityId } = params;
    let input: { summary: string; status?: string; daysSinceLastContact?: number | null; openItems?: number };
    if (entityType === 'lead') {
      this.require(user, 'leads:read');
      const lead = await this.leads.findOneOrFail(org, entityId, undefined, leadScope(user));
      input = { summary: lead.companyName ? `${lead.name}, ${lead.companyName}` : lead.name, status: lead.status, daysSinceLastContact: daysSince(lead.lastContactedAt) };
    } else if (entityType === 'deal') {
      this.require(user, 'deals:read');
      const deal = await this.deals.findOneOrFail(org, entityId);
      input = { summary: `${deal.title} (${deal.stage.name})`, status: deal.status, daysSinceLastContact: daysSince(deal.updatedAt) };
    } else {
      this.require(user, 'clients:read');
      const client = await this.clients.findOneOrFail(org, entityId);
      const [openInvoices, lastConv] = await Promise.all([
        this.invoices.count(org, { clientId: entityId, status: { in: [...OPEN_INVOICE_STATUSES] } }),
        this.conversations.findMany(org, { where: { clientId: entityId }, orderBy: { lastMessageAt: 'desc' }, take: 1 }),
      ]);
      input = { summary: client.name, status: client.status, openItems: openInvoices, daysSinceLastContact: daysSince(lastConv[0]?.lastMessageAt ?? null) };
    }
    const res = await this.ai.suggestNextAction(this.ctx(user, entityType, entityId), { entityType, ...input });
    return { callLogId: res.callLogId, provider: res.provider, model: res.model, entityType, entityId, action: res.output.action, hint: res.output.hint };
  }

  async extractTasks(user: RequestUser, dto: ExtractTasksDto): Promise<AiExtractTasksResponseDto> {
    if (dto.projectId) await this.loadProject(user, dto.projectId);
    const res = await this.ai.extractTasksFromNotes(this.ctx(user, 'project', dto.projectId ?? null), { notes: dto.notes });
    return { callLogId: res.callLogId, provider: res.provider, model: res.model, projectId: dto.projectId ?? null, tasks: res.output };
  }

  /**
   * The human-approval step for extract-tasks: creates the APPROVED list as real tasks through
   * TasksService.create (same validation, audit, progress recalculation and notifications as
   * `POST /tasks`). The project is checked up front so a bad projectId creates nothing.
   */
  async applyExtractedTasks(user: RequestUser, dto: ApplyExtractedTasksDto): Promise<TaskResponseDto[]> {
    await this.loadProject(user, dto.projectId);
    const created: TaskResponseDto[] = [];
    for (const t of dto.tasks) {
      created.push(
        await this.tasks.create(user, {
          projectId: dto.projectId,
          title: t.title,
          description: t.description,
          assigneeId: t.assigneeId,
          dueDate: t.dueDate,
          labels: ['ai-extracted'],
        }),
      );
    }
    return created;
  }

  private loadProject(user: RequestUser, projectId: string) {
    return this.projects.findOneOrFail(user.organizationId, projectId, undefined, projectScope(user));
  }

  private require(user: RequestUser, permission: Permission): void {
    if (!hasPermission(user, permission)) throw new ForbiddenException({ message: 'Insufficient permissions', details: { missing: [permission] } });
  }

  private ctx(user: RequestUser, entityType: string, entityId: string | null) {
    return { organizationId: user.organizationId, userId: user.id, subject: { entityType, entityId } };
  }
}

function daysSince(d: Date | null): number | null {
  return d ? Math.floor((Date.now() - d.getTime()) / DAY_MS) : null;
}
