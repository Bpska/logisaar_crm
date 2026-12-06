/**
 * Pluggable AI assistant provider (EXPANSION DECISIONS, 2026-11-03).
 *
 * All output is a DRAFT: callers must persist it and route it through an explicit
 * human approve/send step (see `WeeklyUpdateDraft`) before it reaches a client. Every
 * call is logged via `AiCallLogService` (prompt, output, model) regardless of provider.
 *
 * The active provider is selected by `AI_PROVIDER` (default: `stub`, no network calls).
 * A real Anthropic-backed provider can be added later behind this same interface —
 * see the commented-out shape at the bottom of this file.
 */
export interface AiThreadMessage {
  direction: 'inbound' | 'outbound';
  body: string;
  at?: string;
}

export interface AiDraftReplyInput {
  /** What the thread is about (subject, client/lead name). */
  context: string;
  /** The latest inbound message being replied to. */
  incomingMessage: string;
  channel?: 'email' | 'whatsapp' | string;
  tone?: 'friendly' | 'formal' | 'concise';
  /** Recent thread, oldest first (already trimmed by the caller). */
  thread?: AiThreadMessage[];
  recipientName?: string;
}

export interface AiSummarizeClientInput {
  clientName: string;
  facts: string[];
}

export interface AiProposalTextInput {
  clientName: string;
  serviceNames: string[];
  notes?: string;
  title?: string;
  total?: string;
}

export interface AiWeeklyUpdateInput {
  projectName: string;
  clientName: string;
  progressPercent: number;
  completedMilestones: string[];
  upcomingMilestones: string[];
  completedTasksCount: number;
  openTasksCount: number;
  riskLevel: string;
  nextSteps: string[];
}

export interface AiScoreLeadInput {
  source: string;
  serviceInterest?: string;
  budgetKnown: boolean;
  activityCount: number;
  status?: string;
  hasEmail?: boolean;
  hasPhone?: boolean;
}

export interface AiLeadScore {
  /** 0-100. A suggestion only: never written to leads.score by the AI layer. */
  score: number;
  rationale: string[];
}

export interface AiSuggestNextActionInput {
  entityType: string;
  summary: string;
  status?: string;
  daysSinceLastContact?: number | null;
  openItems?: number;
}

export interface AiNextAction {
  action: string;
  hint: { kind: 'call' | 'email' | 'whatsapp' | 'meeting' | 'proposal' | 'invoice_followup' | 'task'; dueInDays: number } | null;
}

export interface AiExtractTasksInput {
  notes: string;
}

export interface AiExtractedTask {
  title: string;
  assigneeHint?: string;
  dueHint?: string;
}

/** Every method call MUST be logged by the caller (or by a provider wrapper) via AiCallLogService. */
export interface AiProvider {
  readonly name: string;
  /** Model identifier recorded in ai_call_logs.model (the stub reports 'stub'). */
  readonly model: string | null;
  draftReply(input: AiDraftReplyInput): Promise<string>;
  summarizeClient(input: AiSummarizeClientInput): Promise<string>;
  generateProposalText(input: AiProposalTextInput): Promise<string>;
  generateWeeklyUpdate(input: AiWeeklyUpdateInput): Promise<string>;
  scoreLead(input: AiScoreLeadInput): Promise<AiLeadScore>;
  suggestNextAction(input: AiSuggestNextActionInput): Promise<AiNextAction>;
  extractTasksFromNotes(input: AiExtractTasksInput): Promise<AiExtractedTask[]>;
}

export const AI_PROVIDER = Symbol('AI_PROVIDER');

// ---------------------------------------------------------------------------
// Future: a real Anthropic-backed provider (not implemented yet). Shape only.
// ---------------------------------------------------------------------------
//
// @Injectable()
// export class AnthropicAiProvider implements AiProvider {
//   readonly name = 'anthropic';
//   readonly model = 'claude-...'; // e.g. from ANTHROPIC_MODEL
//   constructor(private readonly config: ConfigService) {}
//   async draftReply(input: AiDraftReplyInput): Promise<string> {
//     // const client = new Anthropic({ apiKey: this.config.get('ANTHROPIC_API_KEY') });
//     // const res = await client.messages.create({ model: 'claude-...', messages: [...] });
//     // return res.content[0].text;
//     throw new Error('not implemented');
//   }
//   // ... remaining methods, same signatures as StubAiProvider
// }
