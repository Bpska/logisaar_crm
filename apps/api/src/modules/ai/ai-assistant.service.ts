import { Inject, Injectable } from '@nestjs/common';
import { AI_PROVIDER } from '../../common/ai/ai-provider';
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
} from '../../common/ai/ai-provider';
import type { Db } from '../../common/prisma/prisma.types';
import { AiCallLogService } from './ai-call-log.service';

/** Who triggered an AI call (for ai_call_logs). */
export interface AiCallContext {
  organizationId: string;
  userId: string | null;
  /** Free-form pointer to what the call was about, e.g. `{ entityType: 'client', entityId }`. Logged with the prompt. */
  subject?: Record<string, unknown>;
}

/** The provider output plus the ai_call_logs row that recorded it. */
export interface AiResult<T> {
  output: T;
  callLogId: string;
  provider: string;
  model: string | null;
}

type ProviderMethod = Exclude<keyof AiProvider, 'name' | 'model'>;

/**
 * Thin facade: calls the active `AiProvider` and logs EVERY call to ai_call_logs (prompt, output,
 * provider, model). Nothing here sends a message or mutates business data: outputs are drafts.
 */
@Injectable()
export class AiAssistantService {
  constructor(
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    private readonly logs: AiCallLogService,
  ) {}

  get providerName(): string {
    return this.provider.name;
  }

  /** Kept as the projects module's entry point (returns the bare text). */
  async generateWeeklyUpdate(organizationId: string, userId: string | null, input: AiWeeklyUpdateInput, db?: Db): Promise<string> {
    return (await this.call({ organizationId, userId }, 'generateWeeklyUpdate', input, (p) => p.generateWeeklyUpdate(input), db)).output;
  }

  summarizeClient(ctx: AiCallContext, input: AiSummarizeClientInput): Promise<AiResult<string>> {
    return this.call(ctx, 'summarizeClient', input, (p) => p.summarizeClient(input));
  }

  draftReply(ctx: AiCallContext, input: AiDraftReplyInput): Promise<AiResult<string>> {
    return this.call(ctx, 'draftReply', input, (p) => p.draftReply(input));
  }

  generateProposalText(ctx: AiCallContext, input: AiProposalTextInput): Promise<AiResult<string>> {
    return this.call(ctx, 'generateProposalText', input, (p) => p.generateProposalText(input));
  }

  scoreLead(ctx: AiCallContext, input: AiScoreLeadInput): Promise<AiResult<AiLeadScore>> {
    return this.call(ctx, 'scoreLead', input, (p) => p.scoreLead(input));
  }

  suggestNextAction(ctx: AiCallContext, input: AiSuggestNextActionInput): Promise<AiResult<AiNextAction>> {
    return this.call(ctx, 'suggestNextAction', input, (p) => p.suggestNextAction(input));
  }

  extractTasksFromNotes(ctx: AiCallContext, input: AiExtractTasksInput): Promise<AiResult<AiExtractedTask[]>> {
    return this.call(ctx, 'extractTasksFromNotes', input, (p) => p.extractTasksFromNotes(input));
  }

  private async call<T>(ctx: AiCallContext, method: ProviderMethod, input: object, run: (p: AiProvider) => Promise<T>, db?: Db): Promise<AiResult<T>> {
    const output = await run(this.provider);
    const callLogId = await this.logs.record(
      {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        provider: this.provider.name,
        model: this.provider.model,
        method,
        prompt: ctx.subject ? { ...ctx.subject, input } : input,
        output,
      },
      db,
    );
    return { output, callLogId, provider: this.provider.name, model: this.provider.model };
  }
}
