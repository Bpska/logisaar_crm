import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { RequestUser } from '../../common/types/request-user';
import { AiFeaturesService } from './ai-features.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const LEAD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PROJECT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const user = (over: Partial<RequestUser> = {}): RequestUser => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  organizationId: ORG,
  organizationSlug: 'acme',
  email: 'a@acme.test',
  name: 'A',
  avatarUrl: null,
  roleId: 'r',
  roleName: 'admin',
  isPortalUser: false,
  clientId: null,
  permissions: ['ai:read', 'ai:write', 'leads:read', 'tasks:read', 'tasks:write', 'proposals:read'],
  ...over,
});

function setup() {
  const ai = {
    scoreLead: jest.fn(() => Promise.resolve({ output: { score: 77, rationale: ['r'] }, callLogId: 'log', provider: 'stub', model: 'stub' })),
    extractTasksFromNotes: jest.fn(() => Promise.resolve({ output: [{ title: 'T' }], callLogId: 'log', provider: 'stub', model: 'stub' })),
  };
  const leads = {
    findOneOrFail: jest.fn(() =>
      Promise.resolve({ id: LEAD, score: 20, source: 'website', serviceInterest: [], estimatedValue: new Prisma.Decimal(0), status: 'new', email: 'x@y.z', phone: null, whatsappNumber: null }),
    ),
    update: jest.fn(),
  };
  const leadActivities = { count: jest.fn(() => Promise.resolve(2)) };
  const projects = { findOneOrFail: jest.fn(() => Promise.resolve({ id: PROJECT })) };
  const tasks = { create: jest.fn((_u: RequestUser, dto: { title: string }) => Promise.resolve({ id: `t-${dto.title}`, title: dto.title })) };
  const none = {} as never;
  const service = new AiFeaturesService(ai as never, none, none, none, none, leads as never, leadActivities as never, projects as never, none, tasks as never);
  return { service, ai, leads, projects, tasks };
}

describe('AiFeaturesService', () => {
  it('score-lead returns a suggestion and never writes leads.score', async () => {
    const { service, leads } = setup();
    const res = await service.scoreLead(user(), LEAD);
    expect(res).toMatchObject({ leadId: LEAD, currentScore: 20, suggestedScore: 77, apply: { method: 'PATCH', path: `/leads/${LEAD}`, body: { score: 77 } } });
    expect(leads.update).not.toHaveBeenCalled();
  });

  it('score-lead applies the sales own-records scope', async () => {
    const { service, leads } = setup();
    const sales = user({ roleName: 'sales' });
    await service.scoreLead(sales, LEAD);
    expect(leads.findOneOrFail).toHaveBeenCalledWith(ORG, LEAD, undefined, { ownerId: sales.id });
  });

  it('extract-tasks checks the project (record scope) before calling the provider', async () => {
    const { service, projects, ai } = setup();
    projects.findOneOrFail.mockRejectedValueOnce(new NotFoundException());
    await expect(service.extractTasks(user({ roleName: 'developer' }), { notes: 'x', projectId: PROJECT })).rejects.toBeInstanceOf(NotFoundException);
    expect(ai.extractTasksFromNotes).not.toHaveBeenCalled();
    expect(projects.findOneOrFail.mock.calls[0]).toEqual([ORG, PROJECT, undefined, expect.objectContaining({ OR: expect.any(Array) })]);
  });

  it('apply creates each approved task through TasksService.create, tagged ai-extracted', async () => {
    const { service, tasks } = setup();
    const due = new Date('2026-11-20T00:00:00Z');
    const created = await service.applyExtractedTasks(user(), { projectId: PROJECT, tasks: [{ title: 'A', dueDate: due }, { title: 'B', assigneeId: 'u2' }] });
    expect(created.map((t) => t.id)).toEqual(['t-A', 't-B']);
    expect(tasks.create).toHaveBeenNthCalledWith(1, expect.anything(), expect.objectContaining({ projectId: PROJECT, title: 'A', dueDate: due, labels: ['ai-extracted'] }));
    expect(tasks.create).toHaveBeenNthCalledWith(2, expect.anything(), expect.objectContaining({ assigneeId: 'u2' }));
  });

  it('apply creates nothing when the project is out of scope', async () => {
    const { service, projects, tasks } = setup();
    projects.findOneOrFail.mockRejectedValueOnce(new NotFoundException());
    await expect(service.applyExtractedTasks(user(), { projectId: PROJECT, tasks: [{ title: 'A' }] })).rejects.toBeInstanceOf(NotFoundException);
    expect(tasks.create).not.toHaveBeenCalled();
  });

  it('draft-proposal-text needs exactly one of proposalId / dealId, and deals:read for a deal', async () => {
    const { service } = setup();
    await expect(service.draftProposalText(user(), {})).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.draftProposalText(user(), { proposalId: PROJECT, dealId: PROJECT })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.draftProposalText(user(), { dealId: PROJECT })).rejects.toBeInstanceOf(ForbiddenException);
  });
});
