import { extractOne, StubAiProvider } from './stub-ai-provider';

describe('StubAiProvider (deterministic, no network)', () => {
  const ai = new StubAiProvider();

  it('identifies itself as the stub model', () => {
    expect(ai.name).toBe('stub');
    expect(ai.model).toBe('stub');
  });

  it('draftReply: same input -> same draft; tone and channel shape it', async () => {
    const input = { context: 'website revamp', incomingMessage: 'Can you share the timeline?', recipientName: 'Sandeep', channel: 'email' as const };
    const a = await ai.draftReply(input);
    expect(await ai.draftReply(input)).toBe(a);
    expect(a).toMatch(/^Hi Sandeep,/);
    expect(a).toContain('Can you share the timeline?');
    expect(a).toContain('Team Logisaar');
    expect(await ai.draftReply({ ...input, tone: 'formal' })).toMatch(/^Dear Sandeep,/);
    const wa = await ai.draftReply({ ...input, channel: 'whatsapp' });
    expect(wa).not.toContain('\n');
    expect(wa).not.toContain('Team Logisaar');
    expect(wa.length).toBeLessThanOrEqual(1000);
  });

  it('summarizeClient lists facts, or says there are none', async () => {
    expect(await ai.summarizeClient({ clientName: 'CarePlus', facts: ['A', 'B'] })).toBe('Summary for CarePlus:\n- A\n- B');
    expect(await ai.summarizeClient({ clientName: 'CarePlus', facts: [] })).toContain('No notable activity');
  });

  it('generateProposalText includes services, title and total when given', async () => {
    const text = await ai.generateProposalText({ clientName: 'KIMS', serviceNames: ['SEO', 'Website'], title: 'Growth plan', total: '150000.00' });
    expect(text.split('\n\n')[0]).toBe('Dear KIMS,');
    expect(text).toContain('Re: Growth plan');
    expect(text).toContain('SEO, Website');
    expect(text).toContain('INR 150000.00');
    expect(await ai.generateProposalText({ clientName: 'X', serviceNames: [] })).toContain('the discussed services');
  });

  it('generateWeeklyUpdate keeps its sectioned format', async () => {
    const text = await ai.generateWeeklyUpdate({
      projectName: 'P', clientName: 'C', progressPercent: 40, completedMilestones: [], upcomingMilestones: ['M2'],
      completedTasksCount: 3, openTasksCount: 2, riskLevel: 'low', nextSteps: [],
    });
    expect(text.split('\n')[0]).toBe('Weekly Update: P (C)');
    expect(text).toContain('Overall progress: 40%');
    expect(text).toContain('- M2');
  });

  it('scoreLead returns a bounded score with a rationale line per factor', async () => {
    const r = await ai.scoreLead({ source: 'referral', serviceInterest: 'seo', budgetKnown: true, activityCount: 10 });
    expect(r.score).toBe(100);
    expect(r.rationale).toEqual(['Base score 40', 'Referral source (+20)', 'Clear service interest: seo (+10)', 'Budget / estimated value known (+15)', '10 logged interaction(s) (+15)']);
    const low = await ai.scoreLead({ source: 'other', budgetKnown: false, activityCount: 0, status: 'lost', hasEmail: false, hasPhone: false });
    expect(low.score).toBe(0);
    expect(low.rationale).toContain('Lead marked lost (-30)');
  });

  it('suggestNextAction returns an action string plus a structured hint per entity', async () => {
    expect(await ai.suggestNextAction({ entityType: 'lead', summary: 'Rath', status: 'new' })).toEqual({ action: expect.stringContaining('Call the lead'), hint: { kind: 'call', dueInDays: 1 } });
    expect((await ai.suggestNextAction({ entityType: 'lead', summary: 'Rath', status: 'qualified' })).hint).toEqual({ kind: 'proposal', dueInDays: 2 });
    expect((await ai.suggestNextAction({ entityType: 'deal', summary: 'D', status: 'won' })).hint).toBeNull();
    expect((await ai.suggestNextAction({ entityType: 'deal', summary: 'D', status: 'open' })).hint).toEqual({ kind: 'meeting', dueInDays: 3 });
    expect((await ai.suggestNextAction({ entityType: 'client', summary: 'C', openItems: 2 })).hint).toEqual({ kind: 'invoice_followup', dueInDays: 1 });
    expect((await ai.suggestNextAction({ entityType: 'client', summary: 'C', openItems: 0, daysSinceLastContact: 30 })).hint).toEqual({ kind: 'whatsapp', dueInDays: 1 });
  });

  it('extractTasksFromNotes: one task per non-empty line, bullets stripped, hints parsed, capped at 20', async () => {
    const notes = ['- Rohit: send revised wireframes by Friday', '* @subham fix login bug tomorrow', '', '1. Update sitemap', '[x] Action: Priyanka will publish blog due 2026-11-20'].join('\n');
    expect(await ai.extractTasksFromNotes({ notes })).toEqual([
      { title: 'Send revised wireframes', assigneeHint: 'Rohit', dueHint: 'Friday' },
      { title: 'Fix login bug tomorrow', assigneeHint: 'subham' },
      { title: 'Update sitemap' },
      { title: 'Publish blog', assigneeHint: 'Priyanka', dueHint: '2026-11-20' },
    ]);
    const many = Array.from({ length: 30 }, (_, i) => `task ${i}`).join('\n');
    expect(await ai.extractTasksFromNotes({ notes: many })).toHaveLength(20);
  });

  it('extractOne does not treat an ordinary verb as an assignee', () => {
    expect(extractOne('Send to client for approval')).toEqual({ title: 'Send to client for approval' });
    expect(extractOne('Review copy before next monday')).toEqual({ title: 'Review copy', dueHint: 'next monday' });
  });
});
