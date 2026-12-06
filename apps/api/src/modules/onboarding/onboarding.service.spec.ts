import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { RequestUser } from '../../common/types/request-user';
import type { OnboardingChecklistRow, OnboardingItemRow } from './onboarding.repository';
import { OnboardingService } from './onboarding.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENT = '22222222-2222-4222-8222-222222222222';
const MANAGER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACTOR: RequestUser = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  organizationId: ORG,
  organizationSlug: 'acme',
  email: 'actor@acme.test',
  name: 'Actor One',
  avatarUrl: null,
  roleId: 'r1',
  roleName: 'admin',
  isPortalUser: false,
  clientId: null,
  permissions: ['onboarding:read', 'onboarding:write'],
};
const NOW = new Date('2026-11-01T10:00:00Z');

function itemRow(overrides: Partial<OnboardingItemRow> = {}): OnboardingItemRow {
  return {
    id: 'item-1',
    organizationId: ORG,
    checklistId: 'chk-1',
    templateItemId: null,
    assigneeId: null,
    completedById: null,
    title: 'Collect brand assets',
    description: null,
    status: 'pending',
    position: 0,
    isRequired: true,
    requiresClientInput: true,
    dueDate: null,
    completedAt: null,
    notes: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

function checklistRow(overrides: Partial<OnboardingChecklistRow> = {}): OnboardingChecklistRow {
  return {
    id: 'chk-1',
    organizationId: ORG,
    clientId: CLIENT,
    projectId: null,
    templateId: 'tpl-1',
    name: 'Care — Onboarding',
    stage: 'kickoff',
    progressPercent: 20,
    startedAt: NOW,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    deletedAt: null,
    items: [],
    ...overrides,
  };
}

function setup() {
  const tx = {};
  const checklists = {
    findOneOrFail: jest.fn(),
    findLatestForClient: jest.fn(),
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn(),
    update: jest.fn(),
  };
  const items = { findOneOrFail: jest.fn(), update: jest.fn(), statuses: jest.fn(), createMany: jest.fn() };
  const templates = { findOneOrFail: jest.fn(), findDefault: jest.fn() };
  const clients = {
    findOneOrFail: jest.fn().mockResolvedValue({ id: CLIENT, name: 'Care', onboardingStage: 'kickoff', accountManagerId: MANAGER }),
    update: jest.fn().mockResolvedValue({}),
  };
  const projects = { findOne: jest.fn() };
  const users = { isAssignableStaff: jest.fn().mockResolvedValue(true) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const activityLog = { log: jest.fn().mockResolvedValue(undefined) };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const events = { emit: jest.fn() };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const service = new OnboardingService(
    checklists as never,
    items as never,
    templates as never,
    clients as never,
    projects as never,
    users as never,
    audit as never,
    activityLog as never,
    notifications as never,
    transactions as never,
    events as never,
  );
  return { service, checklists, items, templates, clients, projects, users, audit, activityLog, notifications, events };
}

describe('OnboardingService.recompute', () => {
  it('writes progress, stage and completion timestamps from the item statuses', async () => {
    const { service, checklists, items } = setup();
    checklists.findOneOrFail.mockResolvedValue(checklistRow({ startedAt: null }));
    items.statuses.mockResolvedValue(['completed', 'completed', 'pending', 'pending', 'pending']);
    checklists.update.mockResolvedValue(checklistRow({ progressPercent: 40, stage: 'collecting_assets' }));
    checklists.findLatestForClient.mockResolvedValue(checklistRow());

    await service.recompute(ORG, 'chk-1', {} as never);

    expect(checklists.update).toHaveBeenCalledWith(
      ORG,
      'chk-1',
      expect.objectContaining({ progressPercent: 40, stage: 'collecting_assets', startedAt: expect.any(Date), completedAt: null }),
      expect.anything(),
    );
  });

  it('syncs client.onboardingStage only for the latest checklist', async () => {
    const { service, checklists, items, clients } = setup();
    checklists.findOneOrFail.mockResolvedValue(checklistRow());
    items.statuses.mockResolvedValue(['completed', 'completed', 'completed', 'pending']);
    checklists.update.mockResolvedValue(checklistRow());

    checklists.findLatestForClient.mockResolvedValue(checklistRow({ id: 'newer' }));
    await service.recompute(ORG, 'chk-1', {} as never);
    expect(clients.update).not.toHaveBeenCalled();

    checklists.findLatestForClient.mockResolvedValue(checklistRow());
    await service.recompute(ORG, 'chk-1', {} as never);
    expect(clients.update).toHaveBeenCalledWith(ORG, CLIENT, { onboardingStage: 'access_setup' }, expect.anything());
  });

  it('auto-activates a client (status onboarding -> active) when its checklist completes', async () => {
    const { service, checklists, items, clients } = setup();
    clients.findOneOrFail.mockResolvedValue({ id: CLIENT, name: 'Care', onboardingStage: 'in_review', status: 'onboarding', accountManagerId: MANAGER });
    checklists.findOneOrFail.mockResolvedValue(checklistRow());
    items.statuses.mockResolvedValue(['completed', 'completed']);
    checklists.update.mockResolvedValue(checklistRow({ progressPercent: 100, stage: 'completed' }));
    checklists.findLatestForClient.mockResolvedValue(checklistRow());

    await service.recompute(ORG, 'chk-1', {} as never);

    expect(clients.update).toHaveBeenCalledWith(ORG, CLIENT, { onboardingStage: 'completed', status: 'active' }, expect.anything());
  });

  it('does not touch status for a client that is already active or paused/churned', async () => {
    const { service, checklists, items, clients } = setup();
    clients.findOneOrFail.mockResolvedValue({ id: CLIENT, name: 'Care', onboardingStage: 'in_review', status: 'active', accountManagerId: MANAGER });
    checklists.findOneOrFail.mockResolvedValue(checklistRow());
    items.statuses.mockResolvedValue(['completed', 'completed']);
    checklists.update.mockResolvedValue(checklistRow({ progressPercent: 100, stage: 'completed' }));
    checklists.findLatestForClient.mockResolvedValue(checklistRow());

    await service.recompute(ORG, 'chk-1', {} as never);

    expect(clients.update).toHaveBeenCalledWith(ORG, CLIENT, { onboardingStage: 'completed' }, expect.anything());
  });

  it('marks the checklist completed at 100% and keeps an existing completedAt', async () => {
    const { service, checklists, items } = setup();
    const done = new Date('2026-10-01T00:00:00Z');
    checklists.findOneOrFail.mockResolvedValue(checklistRow({ completedAt: done }));
    items.statuses.mockResolvedValue(['completed', 'skipped']);
    checklists.update.mockResolvedValue(checklistRow());
    checklists.findLatestForClient.mockResolvedValue(null);
    await service.recompute(ORG, 'chk-1', {} as never);
    expect(checklists.update).toHaveBeenCalledWith(
      ORG,
      'chk-1',
      expect.objectContaining({ progressPercent: 100, stage: 'completed', completedAt: done }),
      expect.anything(),
    );
  });
});

describe('OnboardingService.updateItem', () => {
  function arrange(statuses: string[], before: Partial<OnboardingChecklistRow>, after: Partial<OnboardingChecklistRow>) {
    const ctx = setup();
    ctx.items.findOneOrFail.mockResolvedValue(itemRow());
    ctx.items.update.mockResolvedValue(itemRow({ status: 'completed', completedAt: NOW }));
    ctx.items.statuses.mockResolvedValue(statuses);
    ctx.checklists.findOneOrFail.mockResolvedValueOnce(checklistRow(before)).mockResolvedValue(checklistRow(before));
    ctx.checklists.update.mockResolvedValue(checklistRow(after));
    ctx.checklists.findLatestForClient.mockResolvedValue(checklistRow());
    return ctx;
  }

  it('completing the last item emits client.onboarding.completed exactly once with the new progress', async () => {
    const { service, events, items, activityLog, notifications } = arrange(
      ['completed', 'completed'],
      { progressPercent: 50, stage: 'collecting_assets' },
      { progressPercent: 100, stage: 'completed', completedAt: NOW },
    );
    const dto = await service.updateItem(ACTOR, 'item-1', { status: 'completed' });

    expect(items.update).toHaveBeenCalledWith(
      ORG,
      'item-1',
      expect.objectContaining({ status: 'completed', completedAt: expect.any(Date), completedById: ACTOR.id }),
      expect.anything(),
    );
    expect(events.emit).toHaveBeenCalledTimes(1);
    expect(events.emit).toHaveBeenCalledWith(
      'client.onboarding.completed',
      expect.objectContaining({ entityId: CLIENT, checklistId: 'chk-1', organizationId: ORG }),
    );
    expect(activityLog.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'onboarding.item_completed' }), expect.anything());
    expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ userId: MANAGER, type: 'onboarding_updated' }));
    expect(dto).toMatchObject({ progressPercent: 100, stage: 'completed' });
  });

  it('does not emit when progress stays below 100% or was already 100%', async () => {
    const partial = arrange(['completed', 'pending'], { progressPercent: 0, stage: 'not_started' }, { progressPercent: 50, stage: 'collecting_assets' });
    await partial.service.updateItem(ACTOR, 'item-1', { status: 'completed' });
    expect(partial.events.emit).not.toHaveBeenCalled();

    const already = arrange(['completed', 'completed'], { progressPercent: 100, stage: 'completed' }, { progressPercent: 100, stage: 'completed' });
    await already.service.updateItem(ACTOR, 'item-1', { status: 'completed' });
    expect(already.events.emit).not.toHaveBeenCalled();
  });

  it('reopening an item clears completion fields', async () => {
    const ctx = arrange(['pending', 'completed'], { progressPercent: 100, stage: 'completed' }, { progressPercent: 50, stage: 'collecting_assets' });
    ctx.items.findOneOrFail.mockResolvedValue(itemRow({ status: 'completed', completedAt: NOW, completedById: ACTOR.id }));
    await ctx.service.updateItem(ACTOR, 'item-1', { status: 'pending' });
    expect(ctx.items.update).toHaveBeenCalledWith(ORG, 'item-1', expect.objectContaining({ status: 'pending', completedAt: null, completedById: null }), expect.anything());
    expect(ctx.events.emit).not.toHaveBeenCalled();
  });

  it('rejects an assignee outside the organization', async () => {
    const ctx = arrange(['pending'], {}, {});
    ctx.users.isAssignableStaff.mockResolvedValue(false);
    await expect(ctx.service.updateItem(ACTOR, 'item-1', { status: 'in_progress', assigneeId: MANAGER })).rejects.toThrow(BadRequestException);
  });
});

describe('OnboardingService.create', () => {
  it('requires a template or a default one', async () => {
    const { service, templates } = setup();
    templates.findDefault.mockResolvedValue(null);
    await expect(service.create(ACTOR, { clientId: CLIENT })).rejects.toThrow(BadRequestException);
  });

  it('creates items from the template with due dates and refuses duplicates', async () => {
    const ctx = setup();
    ctx.templates.findDefault.mockResolvedValue({
      id: 'tpl-1',
      name: 'Standard',
      items: [
        { id: 'ti1', title: 'Contract signed', description: null, position: 0, isRequired: true, requiresClientInput: false, dueOffsetDays: 1 },
        { id: 'ti2', title: 'Brand assets', description: null, position: 1, isRequired: true, requiresClientInput: true, dueOffsetDays: 3 },
      ],
    });
    ctx.checklists.create.mockResolvedValue(checklistRow({ progressPercent: 0, stage: 'not_started' }));
    ctx.checklists.findOneOrFail.mockResolvedValue(checklistRow({ progressPercent: 0, stage: 'not_started' }));
    ctx.items.statuses.mockResolvedValue(['pending', 'pending']);
    ctx.checklists.update.mockResolvedValue(checklistRow({ progressPercent: 0, stage: 'not_started' }));
    ctx.checklists.findLatestForClient.mockResolvedValue(checklistRow());

    await ctx.service.create(ACTOR, { clientId: CLIENT });
    const rows = ctx.items.createMany.mock.calls[0]?.[1] as { title: string; dueDate: Date; assigneeId: string }[];
    expect(rows.map((r) => r.title)).toEqual(['Contract signed', 'Brand assets']);
    expect(rows[1]!.dueDate.getTime() - rows[0]!.dueDate.getTime()).toBe(2 * 86_400_000);
    expect(rows[0]!.assigneeId).toBe(MANAGER);

    ctx.checklists.findFirst.mockResolvedValue(checklistRow());
    await expect(ctx.service.create(ACTOR, { clientId: CLIENT })).rejects.toThrow(ConflictException);
  });
});

describe('OnboardingService.getForClient', () => {
  it('returns an empty checklist (not an error) for a client without one', async () => {
    const { service, checklists } = setup();
    checklists.findLatestForClient.mockResolvedValue(null);
    expect(await service.getForClient(ACTOR, CLIENT)).toMatchObject({ id: '', clientId: CLIENT, items: [], progressPercent: 0 });
  });

  it('keeps portal users inside their own client', async () => {
    const { service } = setup();
    const portal: RequestUser = { ...ACTOR, isPortalUser: true, clientId: 'other-client' };
    await expect(service.getForClient(portal, CLIENT)).rejects.toThrow(ForbiddenException);
  });
});
