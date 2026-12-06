import { StubAiProvider } from '../../common/ai/stub-ai-provider';
import { AiAssistantService } from './ai-assistant.service';
import { AiCallLogService } from './ai-call-log.service';
import type { AiCallLogsRepository } from './ai-call-log.repository';

const ORG = '11111111-1111-4111-8111-111111111111';
const USER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('AiAssistantService: every call is logged to ai_call_logs', () => {
  const create = jest.fn((_org: string, data: object) => Promise.resolve({ id: 'log-1', ...data }));
  const logs = new AiCallLogService({ create } as unknown as AiCallLogsRepository);
  const service = new AiAssistantService(new StubAiProvider(), logs);

  beforeEach(() => create.mockClear());

  it('records provider, method, model, prompt (with subject) and output, and returns the log id', async () => {
    const res = await service.scoreLead(
      { organizationId: ORG, userId: USER, subject: { entityType: 'lead', entityId: 'L1' } },
      { source: 'website', budgetKnown: false, activityCount: 1 },
    );
    expect(res).toEqual({ output: { score: 53, rationale: expect.any(Array) }, callLogId: 'log-1', provider: 'stub', model: 'stub' });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      ORG,
      {
        userId: USER,
        provider: 'stub',
        method: 'scoreLead',
        model: 'stub',
        prompt: { entityType: 'lead', entityId: 'L1', input: { source: 'website', budgetKnown: false, activityCount: 1 } },
        output: { score: 53, rationale: res.output.rationale },
      },
      undefined,
    );
  });

  it.each([
    ['summarizeClient', (s: AiAssistantService) => s.summarizeClient({ organizationId: ORG, userId: USER }, { clientName: 'C', facts: [] })],
    ['draftReply', (s: AiAssistantService) => s.draftReply({ organizationId: ORG, userId: USER }, { context: '', incomingMessage: 'hi' })],
    ['generateProposalText', (s: AiAssistantService) => s.generateProposalText({ organizationId: ORG, userId: USER }, { clientName: 'C', serviceNames: [] })],
    ['suggestNextAction', (s: AiAssistantService) => s.suggestNextAction({ organizationId: ORG, userId: USER }, { entityType: 'deal', summary: 'D' })],
    ['extractTasksFromNotes', (s: AiAssistantService) => s.extractTasksFromNotes({ organizationId: ORG, userId: USER }, { notes: 'a\nb' })],
  ])('%s logs exactly one row with its method name', async (method, call) => {
    await call(service);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![1]).toMatchObject({ method, provider: 'stub', model: 'stub', userId: USER });
  });

  it('generateWeeklyUpdate keeps returning bare text (projects module contract) and logs it', async () => {
    const text = await service.generateWeeklyUpdate(ORG, null, {
      projectName: 'P', clientName: 'C', progressPercent: 0, completedMilestones: [], upcomingMilestones: [],
      completedTasksCount: 0, openTasksCount: 0, riskLevel: 'none', nextSteps: [],
    });
    expect(typeof text).toBe('string');
    expect(create.mock.calls[0]![1]).toMatchObject({ method: 'generateWeeklyUpdate', userId: null, output: text });
  });
});
