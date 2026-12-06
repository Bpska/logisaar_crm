import { Injectable } from '@nestjs/common';
import type {
  AiDraftReplyInput,
  AiExtractedTask,
  AiExtractTasksInput,
  AiLeadScore,
  AiNextAction,
  AiProposalTextInput,
  AiProvider,
  AiScoreLeadInput,
  AiSuggestNextActionInput,
  AiSummarizeClientInput,
  AiWeeklyUpdateInput,
} from './ai-provider';

const MAX_EXTRACTED_TASKS = 20;
const DUE_HINT = /\b(?:by|before|due|on)\s+((?:next\s+)?(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|today|eod|eow|end of (?:day|week|month)|\d{4}-\d{2}-\d{2}|\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3,9})\b/i;
const ASSIGNEE_AT = /(?:^|\s)@([a-z][\w.-]*)/i;
const ASSIGNEE_PREFIX = /^([A-Z][a-z]+)(?:\s*:|\s+-|\s+(?:will|should))\s+/;
const ACTION_ITEM = /^(?:todo|action|ai|task)\s*[:-]\s*/i;

/**
 * Deterministic, template-based `AiProvider`. No network calls. Default via AI_PROVIDER=stub
 * (or when AI_PROVIDER is unset). Every method returns a plain-text or structured draft;
 * callers are responsible for the approve/send step and for logging the call.
 */
@Injectable()
export class StubAiProvider implements AiProvider {
  readonly name = 'stub';
  readonly model = 'stub';

  async draftReply(input: AiDraftReplyInput): Promise<string> {
    const tone = input.tone ?? 'friendly';
    const name = input.recipientName?.trim();
    const greeting = tone === 'formal' ? `Dear ${name || 'Sir/Madam'},` : `Hi ${name || 'there'},`;
    const quoted = input.incomingMessage.trim().replace(/\s+/g, ' ').slice(0, 300);
    const ack =
      tone === 'concise'
        ? `Thanks for your message${input.context ? ` about ${input.context}` : ''}.`
        : `Thanks for reaching out${input.context ? ` regarding ${input.context}` : ''}. ${quoted ? `You mentioned: "${quoted}"` : ''}`.trim();
    const body =
      tone === 'concise'
        ? `We're on it and will revert shortly.`
        : `We have noted this and will get back to you shortly with the details.${(input.thread?.length ?? 0) > 1 ? ' Picking up from our earlier conversation, we will keep you posted on every step.' : ''}`;
    const signOff = tone === 'formal' ? 'Warm regards,\nTeam Logisaar' : 'Thanks,\nTeam Logisaar';
    // WhatsApp drafts stay short and drop the formal sign-off.
    if (input.channel === 'whatsapp') return [greeting, ack, body].join(' ').slice(0, 1000);
    return [greeting, ack, body, signOff].join('\n\n');
  }

  async summarizeClient(input: AiSummarizeClientInput): Promise<string> {
    const facts = input.facts.length ? input.facts.map((f) => `- ${f}`).join('\n') : '- No notable activity recorded yet.';
    return `Summary for ${input.clientName}:\n${facts}`;
  }

  async generateProposalText(input: AiProposalTextInput): Promise<string> {
    const services = input.serviceNames.length ? input.serviceNames.join(', ') : 'the discussed services';
    return [
      `Dear ${input.clientName},`,
      input.title ? `Re: ${input.title}` : '',
      `We are pleased to propose ${services} tailored to your requirements.`,
      input.total ? `The total investment for this engagement is INR ${input.total} (taxes as applicable).` : '',
      input.notes ? `Additional notes: ${input.notes}` : '',
      `We look forward to partnering with you.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  async generateWeeklyUpdate(input: AiWeeklyUpdateInput): Promise<string> {
    const completed = input.completedMilestones.length ? input.completedMilestones.map((m) => `- ${m}`).join('\n') : '- None this week';
    const upcoming = input.upcomingMilestones.length ? input.upcomingMilestones.map((m) => `- ${m}`).join('\n') : '- None scheduled';
    const next = input.nextSteps.length ? input.nextSteps.map((n) => `- ${n}`).join('\n') : '- Continue as planned';
    return [
      `Weekly Update: ${input.projectName} (${input.clientName})`,
      ``,
      `Overall progress: ${input.progressPercent}%`,
      `Risk level: ${input.riskLevel}`,
      `Tasks: ${input.completedTasksCount} completed, ${input.openTasksCount} open`,
      ``,
      `Milestones completed this period:`,
      completed,
      ``,
      `Upcoming milestones:`,
      upcoming,
      ``,
      `Next steps:`,
      next,
    ].join('\n');
  }

  async scoreLead(input: AiScoreLeadInput): Promise<AiLeadScore> {
    let score = 40;
    const rationale: string[] = ['Base score 40'];
    if (input.source === 'referral') {
      score += 20;
      rationale.push('Referral source (+20)');
    } else if (input.source === 'website') {
      score += 10;
      rationale.push('Inbound website lead (+10)');
    }
    if (input.serviceInterest) {
      score += 10;
      rationale.push(`Clear service interest: ${input.serviceInterest} (+10)`);
    }
    if (input.budgetKnown) {
      score += 15;
      rationale.push('Budget / estimated value known (+15)');
    }
    const engagement = Math.min(15, input.activityCount * 3);
    if (engagement > 0) {
      score += engagement;
      rationale.push(`${input.activityCount} logged interaction(s) (+${engagement})`);
    }
    if (input.status === 'lost') {
      score -= 30;
      rationale.push('Lead marked lost (-30)');
    }
    if (input.hasEmail === false && input.hasPhone === false) {
      score -= 10;
      rationale.push('No email or phone on file (-10)');
    }
    return { score: Math.max(0, Math.min(100, score)), rationale };
  }

  async suggestNextAction(input: AiSuggestNextActionInput): Promise<AiNextAction> {
    const summary = input.summary.slice(0, 160);
    const stale = input.daysSinceLastContact != null && input.daysSinceLastContact > 7;
    switch (input.entityType) {
      case 'lead':
        if (input.status === 'new' || input.status === 'contacted' || stale)
          return { action: `Call the lead to qualify requirements ("${summary}")${stale ? `; last contact ${input.daysSinceLastContact} days ago` : ''}.`, hint: { kind: 'call', dueInDays: 1 } };
        if (input.status === 'qualified' || input.status === 'proposal_sent')
          return { action: `Send (or follow up on) a proposal for "${summary}".`, hint: { kind: 'proposal', dueInDays: 2 } };
        return { action: `Follow up with the lead ("${summary}") within 2 business days.`, hint: { kind: 'email', dueInDays: 2 } };
      case 'deal':
        if (input.status === 'won' || input.status === 'lost') return { action: `Deal "${summary}" is closed; no action needed.`, hint: null };
        return { action: `Schedule a decision meeting to move "${summary}" to the next stage.`, hint: { kind: 'meeting', dueInDays: 3 } };
      case 'client':
        if ((input.openItems ?? 0) > 0)
          return { action: `Follow up on ${input.openItems} outstanding invoice(s) for "${summary}".`, hint: { kind: 'invoice_followup', dueInDays: 1 } };
        return { action: `Send a check-in WhatsApp to "${summary}" and share the latest project update.`, hint: { kind: 'whatsapp', dueInDays: stale ? 1 : 5 } };
      default:
        return { action: `Based on the current ${input.entityType} status ("${summary}"), follow up within 2 business days.`, hint: { kind: 'task', dueInDays: 2 } };
    }
  }

  async extractTasksFromNotes(input: AiExtractTasksInput): Promise<AiExtractedTask[]> {
    return input.notes
      .split(/\r?\n/)
      .map((line) => line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, '').replace(/^\[[ x]\]\s*/i, '').trim())
      .filter((line) => line.length > 0)
      .slice(0, MAX_EXTRACTED_TASKS)
      .map((line) => extractOne(line))
      .filter((t) => t.title.length > 0);
  }
}

/** Pure: pulls an assignee (`@name` or `Name:` prefix) and a due phrase (`by Friday`) out of one line. */
export function extractOne(line: string): AiExtractedTask {
  let title = line.replace(ACTION_ITEM, '');
  const task: AiExtractedTask = { title: '' };
  const at = ASSIGNEE_AT.exec(title);
  if (at) {
    task.assigneeHint = at[1];
    title = title.replace(at[0], ' ');
  } else {
    const prefix = ASSIGNEE_PREFIX.exec(title);
    if (prefix) {
      task.assigneeHint = prefix[1];
      title = title.slice(prefix[0].length);
    }
  }
  const due = DUE_HINT.exec(title);
  if (due) {
    task.dueHint = due[1];
    title = title.replace(due[0], ' ');
  }
  task.title = title.replace(/\s+/g, ' ').replace(/[\s,;.]+$/, '').trim();
  if (task.title) task.title = task.title.charAt(0).toUpperCase() + task.title.slice(1);
  return task;
}
