import { BadRequestException } from '@nestjs/common';
import type { RequestUser } from '../../common/types/request-user';
import type { ListTasksQueryDto } from './dto/task.dto';
import type { TaskRow } from './tasks.repository';
import { buildTaskFilters, completionFields, TasksService } from './tasks.service';

const ORG = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';
const ASSIGNEE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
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
  permissions: ['tasks:read', 'tasks:write', 'tasks:delete'],
};

function taskRow(overrides: Partial<TaskRow> = {}): TaskRow {
  const now = new Date('2026-11-01T10:00:00Z');
  return {
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    organizationId: ORG,
    projectId: PROJECT,
    milestoneId: null,
    parentTaskId: null,
    assigneeId: null,
    createdById: ACTOR.id,
    title: 'Design homepage',
    description: null,
    status: 'todo',
    priority: 'medium',
    startDate: null,
    dueDate: null,
    completedAt: null,
    estimateHours: null,
    checklist: [],
    labels: [],
    position: 1000,
    isClientVisible: false,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    project: { id: PROJECT, name: 'KIMS Website' },
    assignee: null,
    ...overrides,
  };
}

function setup() {
  const tx = {};
  const tasks = {
    findPage: jest.fn(),
    findOneOrFail: jest.fn(),
    exists: jest.fn().mockResolvedValue(true),
    create: jest.fn(),
    update: jest.fn(),
    softDelete: jest.fn(),
    column: jest.fn().mockResolvedValue([]),
    maxPosition: jest.fn().mockResolvedValue(null),
    setPositions: jest.fn().mockResolvedValue(undefined),
    ancestorIds: jest.fn().mockResolvedValue([]),
  };
  const comments = { findPage: jest.fn(), create: jest.fn() };
  const dependencies = {
    allEdges: jest.fn().mockResolvedValue([]),
    dependenciesOf: jest.fn().mockResolvedValue([]),
    dependentsOf: jest.fn().mockResolvedValue([]),
  };
  const projects = { exists: jest.fn().mockResolvedValue(true) };
  const milestones = { findFirst: jest.fn().mockResolvedValue({ id: 'm1' }) };
  const users = { isAssignableStaff: jest.fn().mockResolvedValue(true) };
  const progress = { recalculate: jest.fn().mockResolvedValue(50) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const events = { emit: jest.fn() };
  const transactions = { run: jest.fn((fn: (db: unknown) => Promise<unknown>) => fn(tx)) };
  const service = new TasksService(
    tasks as never,
    comments as never,
    dependencies as never,
    projects as never,
    milestones as never,
    users as never,
    progress as never,
    audit as never,
    notifications as never,
    transactions as never,
    events as never,
  );
  return { service, tx, tasks, comments, dependencies, projects, milestones, users, progress, audit, notifications, events };
}

describe('buildTaskFilters', () => {
  it('returns an empty filter when nothing is set', () => {
    expect(buildTaskFilters({ page: 1, pageSize: 20 } as ListTasksQueryDto, ACTOR.id)).toEqual({});
  });

  it('combines status, priority, assignee, project, due range, labels, mine and overdue', () => {
    const dueFrom = new Date('2026-11-01');
    const dueTo = new Date('2026-11-30');
    const now = new Date('2026-11-15');
    const where = buildTaskFilters(
      {
        page: 1,
        pageSize: 20,
        status: ['todo', 'in_progress'],
        priority: ['high'],
        assigneeId: 'unassigned',
        projectId: PROJECT,
        dueFrom,
        dueTo,
        labels: ['seo'],
        mine: true,
        overdue: true,
      } as ListTasksQueryDto,
      ACTOR.id,
      now,
    );
    expect(where).toEqual({
      AND: [
        { status: { in: ['todo', 'in_progress'] } },
        { priority: { in: ['high'] } },
        { assigneeId: null },
        { assigneeId: ACTOR.id },
        { projectId: PROJECT },
        { labels: { hasSome: ['seo'] } },
        { dueDate: { gte: dueFrom, lte: dueTo } },
        { dueDate: { lt: now }, status: { not: 'done' } },
      ],
    });
  });
});

describe('completionFields', () => {
  const now = new Date('2026-11-02T00:00:00Z');
  it('stamps completedAt when moving to done', () => expect(completionFields('todo', 'done', now)).toEqual({ completedAt: now }));
  it('clears completedAt when reopening', () => expect(completionFields('done', 'in_progress', now)).toEqual({ completedAt: null }));
  it('leaves it untouched otherwise', () => {
    expect(completionFields('todo', 'in_progress', now)).toEqual({});
    expect(completionFields('done', 'done', now)).toEqual({});
    expect(completionFields('todo', undefined, now)).toEqual({});
  });
});

describe('TasksService', () => {
  describe('create', () => {
    it('appends to the end of the column, audits, recalculates progress and notifies the assignee', async () => {
      const { service, tasks, audit, progress, notifications } = setup();
      tasks.maxPosition.mockResolvedValue(3000);
      tasks.create.mockImplementation((_org: string, data: Record<string, unknown>) => Promise.resolve(taskRow({ ...(data as Partial<TaskRow>), assigneeId: ASSIGNEE })));

      const dto = await service.create(ACTOR, { title: '  Design homepage ', projectId: PROJECT, assigneeId: ASSIGNEE });

      expect(tasks.create).toHaveBeenCalledWith(
        ORG,
        expect.objectContaining({ title: 'Design homepage', position: 4000, status: 'todo', createdById: ACTOR.id }),
        expect.anything(),
      );
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'create', entityType: 'task' }), expect.anything());
      expect(progress.recalculate).toHaveBeenCalledWith(ORG, PROJECT, expect.anything());
      expect(notifications.create).toHaveBeenCalledWith(expect.objectContaining({ userId: ASSIGNEE, type: 'task_assigned' }));
      expect(dto.status).toBe('todo');
    });

    it('does not notify when assigning to yourself', async () => {
      const { service, tasks, notifications } = setup();
      tasks.create.mockResolvedValue(taskRow({ assigneeId: ACTOR.id }));
      await service.create(ACTOR, { title: 'Self task', assigneeId: ACTOR.id });
      expect(notifications.create).not.toHaveBeenCalled();
    });

    it('rejects an assignee outside the organization', async () => {
      const { service, users, tasks } = setup();
      users.isAssignableStaff.mockResolvedValue(false);
      await expect(service.create(ACTOR, { title: 'x', assigneeId: ASSIGNEE })).rejects.toThrow(BadRequestException);
      expect(tasks.create).not.toHaveBeenCalled();
    });

    it('rejects a milestone that is not in the task project', async () => {
      const { service, milestones } = setup();
      milestones.findFirst.mockResolvedValue(null);
      await expect(service.create(ACTOR, { title: 'x', projectId: PROJECT, milestoneId: ASSIGNEE })).rejects.toThrow(BadRequestException);
    });
  });

  describe('move', () => {
    it('moves to another column: stamps completedAt on done, recalculates progress, emits task.completed', async () => {
      const { service, tasks, progress, events, audit } = setup();
      const before = taskRow({ status: 'in_review', position: 1000 });
      tasks.findOneOrFail.mockResolvedValue(before);
      tasks.column.mockResolvedValue([
        { id: 'x1', position: 1000 },
        { id: 'x2', position: 2000 },
      ]);
      tasks.update.mockResolvedValue(taskRow({ status: 'done', position: 1500, completedAt: new Date() }));

      const dto = await service.move(ACTOR, before.id, { status: 'done', position: 1500 });

      expect(tasks.column).toHaveBeenCalledWith(ORG, PROJECT, 'done', expect.anything());
      expect(tasks.update).toHaveBeenCalledWith(
        ORG,
        before.id,
        expect.objectContaining({ status: 'done', position: 1500, completedAt: expect.any(Date) }),
        expect.anything(),
      );
      expect(tasks.setPositions).not.toHaveBeenCalled();
      expect(progress.recalculate).toHaveBeenCalledWith(ORG, PROJECT, expect.anything());
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'update', entityId: before.id }), expect.anything());
      expect(events.emit).toHaveBeenCalledWith('task.completed', expect.objectContaining({ entityId: before.id, organizationId: ORG }));
      expect(dto).toMatchObject({ status: 'done', position: 1500 });
    });

    it('reopening a done task clears completedAt and does not emit', async () => {
      const { service, tasks, events } = setup();
      const before = taskRow({ status: 'done', completedAt: new Date() });
      tasks.findOneOrFail.mockResolvedValue(before);
      tasks.update.mockResolvedValue(taskRow({ status: 'todo', completedAt: null }));
      await service.move(ACTOR, before.id, { status: 'todo', position: 500 });
      expect(tasks.update).toHaveBeenCalledWith(ORG, before.id, expect.objectContaining({ completedAt: null }), expect.anything());
      expect(events.emit).not.toHaveBeenCalled();
    });

    it('reordering inside a column does not touch project progress', async () => {
      const { service, tasks, progress } = setup();
      const before = taskRow({ status: 'todo', position: 1000 });
      tasks.findOneOrFail.mockResolvedValue(before);
      tasks.column.mockResolvedValue([{ id: before.id, position: 1000 }, { id: 'x2', position: 2000 }]);
      tasks.update.mockResolvedValue(taskRow({ status: 'todo', position: 2500 }));
      await service.move(ACTOR, before.id, { status: 'todo', position: 2500 });
      expect(progress.recalculate).not.toHaveBeenCalled();
    });

    it('rebalances the destination column when the new gap is tiny and returns the final position', async () => {
      const { service, tasks } = setup();
      const before = taskRow({ status: 'todo', position: 9000 });
      tasks.findOneOrFail
        .mockResolvedValueOnce(before) // initial load
        .mockResolvedValueOnce(taskRow({ status: 'todo', position: 2000 })); // reload after respacing
      tasks.column.mockResolvedValue([
        { id: 'x1', position: 1000 },
        { id: 'x2', position: 1000.0000001 },
        { id: before.id, position: 9000 },
      ]);
      tasks.update.mockResolvedValue(taskRow({ status: 'todo', position: 1000.00000005 }));

      const dto = await service.move(ACTOR, before.id, { status: 'todo', position: 1000.00000005 });

      expect(tasks.setPositions).toHaveBeenCalledTimes(1);
      const persisted = tasks.setPositions.mock.calls[0]?.[1] as { id: string; position: number }[];
      expect(persisted.map((p) => p.position).sort((a, b) => a - b)).toEqual([1000, 2000, 3000]);
      expect(dto.position).toBe(2000);
    });

    it('is a no-op when status and position are unchanged', async () => {
      const { service, tasks, audit } = setup();
      const before = taskRow({ status: 'todo', position: 1000 });
      tasks.findOneOrFail.mockResolvedValue(before);
      await service.move(ACTOR, before.id, { status: 'todo', position: 1000 });
      expect(tasks.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('rejects non-finite positions', async () => {
      const { service, tasks } = setup();
      tasks.findOneOrFail.mockResolvedValue(taskRow());
      await expect(service.move(ACTOR, 'x', { status: 'todo', position: Number.NaN })).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('changing status appends to the new column, recalculates progress and clears milestone on project change', async () => {
      const { service, tasks, progress } = setup();
      const before = taskRow({ status: 'todo', milestoneId: 'm0' });
      tasks.findOneOrFail.mockResolvedValue(before);
      tasks.maxPosition.mockResolvedValue(7000);
      tasks.update.mockResolvedValue(taskRow({ status: 'done', projectId: 'new-project' }));
      await service.update(ACTOR, before.id, { status: 'done', projectId: '33333333-3333-4333-8333-333333333333' });
      expect(tasks.update).toHaveBeenCalledWith(
        ORG,
        before.id,
        expect.objectContaining({ status: 'done', milestoneId: null, position: 8000, completedAt: expect.any(Date) }),
        expect.anything(),
      );
      // old project and new project are both recalculated
      expect(progress.recalculate).toHaveBeenCalledTimes(2);
    });

    it('notifies only when the assignee actually changes', async () => {
      const { service, tasks, notifications } = setup();
      tasks.findOneOrFail.mockResolvedValue(taskRow({ assigneeId: ASSIGNEE }));
      tasks.update.mockResolvedValue(taskRow({ assigneeId: ASSIGNEE, title: 'Renamed' }));
      await service.update(ACTOR, 'x', { title: 'Renamed' });
      expect(notifications.create).not.toHaveBeenCalled();
    });

    it('refuses a parent that would create a cycle', async () => {
      const { service, tasks } = setup();
      const before = taskRow();
      tasks.findOneOrFail.mockResolvedValue(before);
      tasks.ancestorIds.mockResolvedValue([before.id]);
      await expect(service.update(ACTOR, before.id, { parentTaskId: ASSIGNEE })).rejects.toThrow(/cycle/);
    });
  });

  describe('remove', () => {
    it('soft-deletes, audits and recalculates the project', async () => {
      const { service, tasks, audit, progress } = setup();
      tasks.findOneOrFail.mockResolvedValue(taskRow());
      await service.remove(ACTOR, 'x');
      expect(tasks.softDelete).toHaveBeenCalledWith(ORG, 'x', expect.anything());
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'delete' }), expect.anything());
      expect(progress.recalculate).toHaveBeenCalledWith(ORG, PROJECT, expect.anything());
    });
  });

  describe('comments', () => {
    it('notifies mentions (valid staff only) and the assignee once each, never the author', async () => {
      const { service, tasks, comments, users, notifications } = setup();
      tasks.findOneOrFail.mockResolvedValue(taskRow({ assigneeId: ASSIGNEE }));
      users.isAssignableStaff.mockImplementation((_org: string, id: string) => Promise.resolve(id !== 'bad'));
      comments.create.mockResolvedValue({
        id: 'cm1',
        organizationId: ORG,
        taskId: 'x',
        authorId: ACTOR.id,
        body: 'ping',
        bodyJson: null,
        mentions: ['m1'],
        editedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        author: null,
      });
      await service.addComment(ACTOR, 'x', { body: 'ping', mentions: ['m1', 'bad', ACTOR.id] });
      expect(comments.create).toHaveBeenCalledWith(ORG, expect.objectContaining({ mentions: ['m1', ACTOR.id] }), expect.anything());
      const types = notifications.create.mock.calls.map((c) => [c[0].userId, c[0].type]);
      expect(types).toEqual([
        ['m1', 'mention'],
        [ASSIGNEE, 'task_commented'],
      ]);
    });
  });
});
