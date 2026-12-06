import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);
/** 1x1 transparent PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** Delivery domain: tasks, time entries, onboarding, files, reports and audit (real Postgres, no Redis). */
describe('Delivery (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let events: EventEmitter2;
  let adminToken: string;
  let adminId: string;
  let memberToken: string;
  let memberId: string;
  let portalToken: string;

  const created = {
    clients: [] as string[],
    projects: [] as string[],
    tasks: [] as string[],
    timeEntries: [] as string[],
    templates: [] as string[],
    checklists: [] as string[],
    files: [] as { id: string; storageKey: string }[],
  };
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).send({ email, password }).expect(200);
    return res.body as { accessToken: string; user: { id: string } };
  }

  let clientId: string;
  let projectId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);
    events = app.get(EventEmitter2);
    const admin = await login('admin@logisaar.in', 'Admin@123');
    adminToken = admin.accessToken;
    adminId = admin.user.id;
    const member = await login('subham@logisaar.in', 'Staff@123');
    memberToken = member.accessToken;
    memberId = member.user.id;
    portalToken = (await login('portal@client-demo.in', 'Client@123')).accessToken;

    const client = await http().post(`${API}/clients`).set(auth(adminToken)).send({ name: `E2E Delivery Client ${RUN}` }).expect(201);
    clientId = client.body.id;
    created.clients.push(clientId);
    const project = await http()
      .post(`${API}/projects`)
      .set(auth(adminToken))
      .send({ name: `E2E Delivery Project ${RUN}`, clientId, status: 'in_progress' })
      .expect(201);
    projectId = project.body.id;
    created.projects.push(projectId);
  });

  afterAll(async () => {
    if (prisma) {
      const entityIds = [
        ...created.clients,
        ...created.projects,
        ...created.tasks,
        ...created.timeEntries,
        ...created.templates,
        ...created.checklists,
        ...created.files.map((f) => f.id),
      ];
      const items = await prisma.onboardingItem.findMany({ where: { checklistId: { in: created.checklists } }, select: { id: true } });
      entityIds.push(...items.map((i) => i.id));
      const commentIds = (await prisma.taskComment.findMany({ where: { taskId: { in: created.tasks } }, select: { id: true } })).map((c) => c.id);
      entityIds.push(...commentIds);

      await prisma.timeEntry.deleteMany({ where: { OR: [{ id: { in: created.timeEntries } }, { projectId: { in: created.projects } }] } });
      await prisma.taskComment.deleteMany({ where: { taskId: { in: created.tasks } } });
      await prisma.task.deleteMany({ where: { OR: [{ id: { in: created.tasks } }, { projectId: { in: created.projects } }] } });
      await prisma.file.deleteMany({ where: { id: { in: created.files.map((f) => f.id) } } });
      await prisma.onboardingItem.deleteMany({ where: { checklistId: { in: created.checklists } } });
      await prisma.onboardingChecklist.deleteMany({ where: { OR: [{ id: { in: created.checklists } }, { clientId: { in: created.clients } }] } });
      await prisma.onboardingTemplateItem.deleteMany({ where: { templateId: { in: created.templates } } });
      await prisma.onboardingTemplate.deleteMany({ where: { id: { in: created.templates } } });
      await prisma.projectMember.deleteMany({ where: { projectId: { in: created.projects } } });
      await prisma.milestone.deleteMany({ where: { projectId: { in: created.projects } } });
      await prisma.project.deleteMany({ where: { id: { in: created.projects } } });
      await prisma.notification.deleteMany({ where: { OR: [{ entityId: { in: entityIds } }, { userId: { in: [adminId, memberId] }, title: { contains: RUN } }] } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.client.deleteMany({ where: { id: { in: created.clients } } });
      // Stored bytes from the local driver.
      const { rm, rmdir } = await import('node:fs/promises');
      for (const f of created.files) {
        const entityDir = resolve(process.cwd(), 'uploads', dirname(f.storageKey)); // <org>/<entityType>/<entityId>
        await rm(entityDir, { recursive: true, force: true });
        // Prune now-empty parents (rmdir refuses non-empty ones, which is what we want).
        await rmdir(dirname(entityDir)).catch(() => undefined);
        await rmdir(dirname(dirname(entityDir))).catch(() => undefined);
      }
    }
    await app?.close();
  });

  async function createTask(body: Record<string, unknown>) {
    const res = await http().post(`${API}/tasks`).set(auth(adminToken)).send({ projectId, ...body }).expect(201);
    created.tasks.push(res.body.id);
    return res.body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  }

  // ---------------------------------------------------------------------------
  describe('tasks', () => {
    let t1: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    let t2: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    let t3: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

    it('creates tasks (web shape), appends positions per column and notifies the assignee', async () => {
      t1 = await createTask({
        title: `Wireframes ${RUN}`,
        priority: 'high',
        assigneeId: memberId,
        dueDate: '2026-12-01T00:00:00.000Z',
        estimateHours: 4.5,
        labels: ['design', 'web'],
        checklist: [{ text: 'Home' }, { text: 'Pricing', done: true }],
      });
      t2 = await createTask({ title: `Build ${RUN}` });
      t3 = await createTask({ title: `QA ${RUN}` });

      expect(t1).toMatchObject({
        projectId,
        project: { id: projectId },
        status: 'todo',
        priority: 'high',
        assigneeId: memberId,
        assignee: { id: memberId, firstName: expect.any(String) },
        estimateHours: '4.50',
        labels: ['design', 'web'],
        position: 1000,
        completedAt: null,
      });
      expect(t1.checklist).toHaveLength(2);
      expect(t1.checklist[0]).toMatchObject({ id: expect.any(String), text: 'Home', done: false });
      expect([t2.position, t3.position]).toEqual([2000, 3000]);

      const inbox = await http().get(`${API}/notifications`).query({ unread: true }).set(auth(memberToken)).expect(200);
      expect(inbox.body.data.some((n: { entityId: string; type: string }) => n.entityId === t1.id && n.type === 'task_assigned')).toBe(true);
    });

    it('lists with filters: status, priority, assignee, project, labels, due range, mine and search', async () => {
      const get = (query: Record<string, unknown>, token = adminToken) => http().get(`${API}/tasks`).query(query).set(auth(token)).expect(200);

      const byProject = await get({ projectId, sort: 'position' });
      expect(byProject.body.data.map((t: { id: string }) => t.id)).toEqual([t1.id, t2.id, t3.id]);
      expect(byProject.body.meta).toMatchObject({ page: 1, total: 3 });

      expect((await get({ projectId, priority: 'high' })).body.data.map((t: { id: string }) => t.id)).toEqual([t1.id]);
      expect((await get({ projectId, assigneeId: memberId })).body.data).toHaveLength(1);
      expect((await get({ projectId, assigneeId: 'unassigned' })).body.data).toHaveLength(2);
      expect((await get({ projectId, labels: 'web,seo' })).body.data.map((t: { id: string }) => t.id)).toEqual([t1.id]);
      expect((await get({ projectId, dueFrom: '2026-11-30', dueTo: '2026-12-02' })).body.data).toHaveLength(1);
      expect((await get({ projectId, q: 'build' })).body.data.map((t: { id: string }) => t.id)).toEqual([t2.id]);
      expect((await get({ projectId, status: 'todo,in_progress' })).body.meta.total).toBe(3);

      const mine = await get({ projectId, mine: true }, memberToken);
      expect(mine.body.data.map((t: { id: string }) => t.id)).toEqual([t1.id]);
      await http().get(`${API}/tasks`).query({ sort: 'passwordHash' }).set(auth(adminToken)).expect(400);
      await http().get(`${API}/tasks`).query({ status: 'nope' }).set(auth(adminToken)).expect(400);
    });

    it('moves tasks across columns with float positions, recalculating project progress and emitting task.completed', async () => {
      const completed: unknown[] = [];
      const listener = (e: unknown) => completed.push(e);
      events.on('task.completed', listener);
      try {
        const move = (id: string, body: Record<string, unknown>) => http().patch(`${API}/tasks/${id}/move`).set(auth(adminToken)).send(body);

        const r1 = await move(t1.id, { status: 'done', position: 1000 }).expect(200);
        expect(r1.body).toMatchObject({ status: 'done', position: 1000, completedAt: expect.any(String) });
        expect(completed).toHaveLength(1);
        expect(completed[0]).toMatchObject({ entityId: t1.id, entityType: 'task' });
        let project = await http().get(`${API}/projects/${projectId}`).set(auth(adminToken)).expect(200);
        expect(project.body.progressPercent).toBe(33);

        await move(t2.id, { status: 'done', position: 2000 }).expect(200);
        await move(t3.id, { status: 'done', position: 1500 }).expect(200); // between t1 and t2
        project = await http().get(`${API}/projects/${projectId}`).set(auth(adminToken)).expect(200);
        expect(project.body.progressPercent).toBe(100);
        const column = await http().get(`${API}/tasks`).query({ projectId, status: 'done', sort: 'position' }).set(auth(adminToken)).expect(200);
        expect(column.body.data.map((t: { id: string }) => t.id)).toEqual([t1.id, t3.id, t2.id]);

        // Float exhaustion: drop right next to a neighbour -> the column is re-spaced, order preserved.
        const tiny = await move(t3.id, { status: 'done', position: 1000.0000001 }).expect(200);
        const respaced = await http().get(`${API}/tasks`).query({ projectId, status: 'done', sort: 'position' }).set(auth(adminToken)).expect(200);
        expect(respaced.body.data.map((t: { id: string }) => t.id)).toEqual([t1.id, t3.id, t2.id]);
        const positions = respaced.body.data.map((t: { position: number }) => t.position);
        expect(positions).toEqual([1000, 2000, 3000]);
        expect(tiny.body.position).toBe(2000);

        // Reopen: progress drops, completedAt cleared, no second task.completed.
        const reopened = await move(t2.id, { status: 'in_progress', position: 1000 }).expect(200);
        expect(reopened.body).toMatchObject({ status: 'in_progress', completedAt: null });
        project = await http().get(`${API}/projects/${projectId}`).set(auth(adminToken)).expect(200);
        expect(project.body.progressPercent).toBe(67);
        expect(completed).toHaveLength(3);

        await move(t2.id, { status: 'nope', position: 1 }).expect(400);
        await move(t2.id, { status: 'done' }).expect(400);
        await http().patch(`${API}/tasks/${'00000000-0000-4000-8000-000000000000'}/move`).set(auth(adminToken)).send({ status: 'done', position: 1 }).expect(404);
      } finally {
        events.off('task.completed', listener);
      }
    });

    it('updates fields, toggles checklist items, validates references and keeps a member from deleting', async () => {
      const upd = await http().patch(`${API}/tasks/${t1.id}`).set(auth(adminToken)).send({ title: `Wireframes v2 ${RUN}`, dueDate: null }).expect(200);
      expect(upd.body).toMatchObject({ title: `Wireframes v2 ${RUN}`, dueDate: null });

      const itemId = t1.checklist[0].id as string;
      const tick = await http().patch(`${API}/tasks/${t1.id}/checklist/${itemId}`).set(auth(memberToken)).send({ done: true }).expect(200);
      expect(tick.body.checklist.find((i: { id: string }) => i.id === itemId).done).toBe(true);
      const replaced = await http().put(`${API}/tasks/${t1.id}/checklist`).set(auth(adminToken)).send({ items: [{ id: itemId, text: 'Home page', done: true }, { text: 'FAQ' }] }).expect(200);
      expect(replaced.body.checklist.map((i: { text: string }) => i.text)).toEqual(['Home page', 'FAQ']);
      await http().patch(`${API}/tasks/${t1.id}/checklist/not-there`).set(auth(adminToken)).send({ done: true }).expect(400);

      await http().patch(`${API}/tasks/${t1.id}`).set(auth(adminToken)).send({ assigneeId: '00000000-0000-4000-8000-000000000000' }).expect(400);
      await http().patch(`${API}/tasks/${t1.id}`).set(auth(adminToken)).send({ projectId: '00000000-0000-4000-8000-000000000000' }).expect(400);
      await http().patch(`${API}/tasks/${t1.id}`).set(auth(adminToken)).send({ parentTaskId: t1.id }).expect(400);
      const res = await http().delete(`${API}/tasks/${t3.id}`).set(auth(memberToken)).expect(403);
      expect(res.body.details).toMatchObject({ missing: ['tasks:delete'] });
    });

    it('comments: lists oldest first, notifies the assignee and mentions', async () => {
      const first = await http().post(`${API}/tasks/${t1.id}/comments`).set(auth(adminToken)).send({ body: `Looks good ${RUN}`, mentions: [memberId] }).expect(201);
      expect(first.body).toMatchObject({ taskId: t1.id, body: `Looks good ${RUN}`, author: { id: adminId }, mentions: [memberId] });
      await http().post(`${API}/tasks/${t1.id}/comments`).set(auth(memberToken)).send({ body: 'Thanks' }).expect(201);
      const list = await http().get(`${API}/tasks/${t1.id}/comments`).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((c: { body: string }) => c.body)).toEqual([`Looks good ${RUN}`, 'Thanks']);
      expect(list.body.data[0].author).toMatchObject({ firstName: expect.any(String) });
      const inbox = await http().get(`${API}/notifications`).query({ unread: true }).set(auth(memberToken)).expect(200);
      expect(inbox.body.data.some((n: { type: string; entityId: string }) => n.type === 'mention' && n.entityId === t1.id)).toBe(true);
      const adminInbox = await http().get(`${API}/notifications`).query({ unread: true }).set(auth(adminToken)).expect(200);
      expect(adminInbox.body.data.some((n: { type: string; entityId: string }) => n.type === 'task_commented' && n.entityId === t1.id)).toBe(false); // admin is the assignee? no: member is
      await http().post(`${API}/tasks/${t1.id}/comments`).set(auth(adminToken)).send({ body: '' }).expect(400);
    });

    it('soft-deletes a task (audited), recalculates progress and keeps the row', async () => {
      await http().delete(`${API}/tasks/${t3.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/tasks/${t3.id}`).set(auth(adminToken)).expect(404);
      expect((await prisma.task.findUnique({ where: { id: t3.id } }))?.deletedAt).not.toBeNull();
      const audits = await prisma.auditLog.findMany({ where: { entityId: t3.id }, orderBy: { createdAt: 'asc' } });
      expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining(['create', 'update', 'delete']));
      const project = await http().get(`${API}/projects/${projectId}`).set(auth(adminToken)).expect(200);
      expect(project.body.progressPercent).toBe(50); // t1 done, t2 in progress
    });

    it('blocks portal users from staff task endpoints', async () => {
      await http().get(`${API}/tasks`).set(auth(portalToken)).expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('time entries', () => {
    let taskId: string;
    beforeAll(async () => {
      taskId = (await createTask({ title: `Timed ${RUN}` })).id;
    });

    it('logs time by range and by minutes, derives the project from the task, and totals it', async () => {
      const a = await http()
        .post(`${API}/time-entries`)
        .set(auth(adminToken))
        .send({ taskId, startedAt: '2026-10-05T09:00:00.000Z', endedAt: '2026-10-05T11:00:00.000Z', hourlyRate: '1000', description: `Dev ${RUN}` })
        .expect(201);
      created.timeEntries.push(a.body.id);
      expect(a.body).toMatchObject({ userId: adminId, projectId, taskId, minutes: 120, running: false, billable: true, hourlyRate: '1000.00', amountInr: '2000.00' });

      const b = await http()
        .post(`${API}/time-entries`)
        .set(auth(memberToken))
        .send({ projectId, startedAt: '2026-10-06T09:00:00.000Z', minutes: 60, billable: false })
        .expect(201);
      created.timeEntries.push(b.body.id);
      expect(b.body).toMatchObject({ userId: memberId, minutes: 60, endedAt: '2026-10-06T10:00:00.000Z', amountInr: null });

      const range = { projectId, from: '2026-10-01', to: '2026-10-31' };
      const list = await http().get(`${API}/time-entries`).query({ ...range, sort: 'startedAt' }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((e: { id: string }) => e.id)).toEqual([a.body.id, b.body.id]);
      expect((await http().get(`${API}/time-entries`).query({ projectId, userId: memberId }).set(auth(adminToken)).expect(200)).body.data).toHaveLength(1);
      expect((await http().get(`${API}/time-entries`).query({ taskId }).set(auth(adminToken)).expect(200)).body.meta.total).toBe(1);
      expect((await http().get(`${API}/time-entries`).query({ ...range, mine: true }).set(auth(memberToken)).expect(200)).body.data).toHaveLength(1);

      const totals = await http().get(`${API}/time-entries/totals`).query(range).set(auth(adminToken)).expect(200);
      expect(totals.body).toMatchObject({ entryCount: 2, totalMinutes: 180, billableMinutes: 120, billableAmountInr: '2000.00' });
      expect(totals.body.byUser.map((u: { userId: string; minutes: number }) => [u.userId, u.minutes])).toEqual([[adminId, 120], [memberId, 60]]);
      expect(totals.body.byProject).toEqual([{ projectId, projectName: `E2E Delivery Project ${RUN}`, minutes: 180 }]);
    });

    it('runs a single timer at a time: start, 409 on a second start, stop, edit, delete', async () => {
      const started = await http().post(`${API}/time-entries/start`).set(auth(memberToken)).send({ taskId, description: `Timer ${RUN}` }).expect(201);
      created.timeEntries.push(started.body.id);
      expect(started.body).toMatchObject({ running: true, endedAt: null, minutes: 0, projectId });
      await http().post(`${API}/time-entries/start`).set(auth(memberToken)).send({}).expect(409);
      expect((await http().get(`${API}/time-entries`).query({ running: true, userId: memberId }).set(auth(adminToken)).expect(200)).body.data).toHaveLength(1);

      const stopped = await http().post(`${API}/time-entries/${started.body.id}/stop`).set(auth(memberToken)).expect(200);
      expect(stopped.body).toMatchObject({ running: false, endedAt: expect.any(String) });
      await http().post(`${API}/time-entries/${started.body.id}/stop`).set(auth(memberToken)).expect(409);

      const edited = await http().patch(`${API}/time-entries/${started.body.id}`).set(auth(memberToken)).send({ minutes: 30, description: 'Edited' }).expect(200);
      expect(edited.body).toMatchObject({ minutes: 30, description: 'Edited' });
      await http().patch(`${API}/time-entries/${started.body.id}`).set(auth(memberToken)).send({ endedAt: '1999-01-01T00:00:00Z' }).expect(400);
    });

    it('enforces ownership, validation and permissions', async () => {
      const own = created.timeEntries[0] as string; // admin's entry
      await http().patch(`${API}/time-entries/${own}`).set(auth(memberToken)).send({ description: 'hijack' }).expect(403);
      await http().post(`${API}/time-entries`).set(auth(memberToken)).send({ userId: adminId, startedAt: '2026-10-07T09:00:00Z', minutes: 5 }).expect(403);
      await http().post(`${API}/time-entries`).set(auth(adminToken)).send({ projectId, startedAt: '2026-10-07T09:00:00Z', minutes: 5000 }).expect(400);
      await http().post(`${API}/time-entries`).set(auth(adminToken)).send({ taskId: '00000000-0000-4000-8000-000000000000', startedAt: '2026-10-07T09:00:00Z', minutes: 5 }).expect(400);
      await http().delete(`${API}/time-entries/${created.timeEntries[1]}`).set(auth(memberToken)).expect(403); // members lack time_entries:delete
      await http().delete(`${API}/time-entries/${created.timeEntries[1]}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/time-entries/${created.timeEntries[1]}`).set(auth(adminToken)).expect(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('onboarding', () => {
    it('manages templates (CRUD, single default, name uniqueness)', async () => {
      const tpl = await http()
        .post(`${API}/onboarding/templates`)
        .set(auth(adminToken))
        .send({
          name: `E2E Template ${RUN}`,
          items: [
            { title: 'Sign contract', dueOffsetDays: 1, requiresClientInput: false },
            { title: 'Send brand assets', dueOffsetDays: 3, requiresClientInput: true },
            { title: 'Share GA access', dueOffsetDays: 5 },
            { title: 'WhatsApp number', dueOffsetDays: 7 },
          ],
        })
        .expect(201);
      created.templates.push(tpl.body.id);
      expect(tpl.body.items.map((i: { title: string; position: number }) => [i.title, i.position])).toEqual([
        ['Sign contract', 0],
        ['Send brand assets', 1],
        ['Share GA access', 2],
        ['WhatsApp number', 3],
      ]);
      await http().post(`${API}/onboarding/templates`).set(auth(adminToken)).send({ name: `E2E Template ${RUN}`, items: [{ title: 'x' }] }).expect(409);

      const upd = await http().patch(`${API}/onboarding/templates/${tpl.body.id}`).set(auth(adminToken)).send({ description: 'updated' }).expect(200);
      expect(upd.body).toMatchObject({ description: 'updated', isDefault: false });
      expect(upd.body.items).toHaveLength(4);

      const list = await http().get(`${API}/onboarding/templates`).query({ q: `E2E Template ${RUN}` }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((t: { id: string }) => t.id)).toEqual([tpl.body.id]);
      await http().post(`${API}/onboarding/templates`).set(auth(memberToken)).send({ name: 'nope', items: [{ title: 'x' }] }).expect(403);
      await http().get(`${API}/onboarding/templates`).set(auth(portalToken)).expect(403);
    });

    it('creates a checklist, recomputes progress + stage per item and emits client.onboarding.completed at 100%', async () => {
      const templateId = created.templates[0] as string;
      const completedEvents: { entityId: string; checklistId: string }[] = [];
      const listener = (e: { entityId: string; checklistId: string }) => completedEvents.push(e);
      events.on('client.onboarding.completed', listener);
      try {
        const empty = await http().get(`${API}/onboarding/checklists/${clientId}`).set(auth(adminToken)).expect(200);
        expect(empty.body).toMatchObject({ id: '', items: [], progressPercent: 0 });

        const res = await http().post(`${API}/onboarding/checklists`).set(auth(adminToken)).send({ clientId, templateId }).expect(201);
        created.checklists.push(res.body.id);
        expect(res.body).toMatchObject({ clientId, stage: 'not_started', progressPercent: 0 });
        expect(res.body.items).toHaveLength(4);
        expect(res.body.items[0]).toMatchObject({ title: 'Sign contract', status: 'pending', dueDate: expect.any(String), completedAt: null });
        await http().post(`${API}/onboarding/checklists`).set(auth(adminToken)).send({ clientId, templateId }).expect(409);

        const read = await http().get(`${API}/onboarding/checklists/${clientId}`).set(auth(adminToken)).expect(200);
        expect(read.body.id).toBe(res.body.id);
        const itemIds = read.body.items.map((i: { id: string }) => i.id) as string[];

        const patch = (id: string, status: string, token = adminToken) => http().patch(`${API}/onboarding/items/${id}`).set(auth(token)).send({ status });

        const p1 = await patch(itemIds[0] as string, 'completed').expect(200);
        expect(p1.body).toMatchObject({ progressPercent: 25, stage: 'collecting_assets' });
        expect(p1.body.items[0]).toMatchObject({ status: 'completed', completedAt: expect.any(String) });
        expect((await prisma.client.findUnique({ where: { id: clientId } }))?.onboardingStage).toBe('collecting_assets');

        await patch(itemIds[1] as string, 'completed').expect(200);
        const p3 = await patch(itemIds[2] as string, 'skipped').expect(200);
        expect(p3.body).toMatchObject({ progressPercent: 75, stage: 'access_setup' });
        expect(completedEvents).toHaveLength(0);

        const back = await patch(itemIds[0] as string, 'pending').expect(200);
        expect(back.body.progressPercent).toBe(50);
        expect(back.body.items[0].completedAt).toBeNull();
        await patch(itemIds[0] as string, 'completed').expect(200);

        const done = await patch(itemIds[3] as string, 'completed').expect(200);
        expect(done.body).toMatchObject({ progressPercent: 100, stage: 'completed', completedAt: expect.any(String) });
        expect((await prisma.client.findUnique({ where: { id: clientId } }))?.onboardingStage).toBe('completed');
        expect(completedEvents).toEqual([{ organizationId: expect.any(String), entityType: 'client', entityId: clientId, actorId: adminId, checklistId: res.body.id }]);

        await patch(itemIds[3] as string, 'completed').expect(200); // idempotent: no second event
        expect(completedEvents).toHaveLength(1);

        await http().patch(`${API}/onboarding/items/${itemIds[0]}`).set(auth(adminToken)).send({ status: 'bogus' }).expect(400);
        await http().patch(`${API}/onboarding/items/${'00000000-0000-4000-8000-000000000000'}`).set(auth(adminToken)).send({ status: 'completed' }).expect(404);
        await patch(itemIds[0] as string, 'pending', portalToken).expect(403);
        expect((await http().get(`${API}/onboarding/checklists/${clientId}`).set(auth(portalToken)).expect(403)).body.statusCode).toBe(403);
      } finally {
        events.off('client.onboarding.completed', listener);
      }
    });

    it('deletes a template with soft delete', async () => {
      const spare = await http().post(`${API}/onboarding/templates`).set(auth(adminToken)).send({ name: `E2E Spare ${RUN}`, items: [{ title: 'a' }] }).expect(201);
      created.templates.push(spare.body.id);
      await http().delete(`${API}/onboarding/templates/${spare.body.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/onboarding/templates/${spare.body.id}`).set(auth(adminToken)).expect(404);
      expect((await prisma.onboardingTemplate.findUnique({ where: { id: spare.body.id } }))?.deletedAt).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('files', () => {
    let fileId: string;
    const upload = (token: string, buffer: Buffer, filename: string, contentType: string, fields: Record<string, string> = { entityType: 'client', entityId: clientId }) => {
      let req = http().post(`${API}/files`).set(auth(token));
      for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
      return req.attach('file', buffer, { filename, contentType });
    };

    it('uploads (multipart), lists by entity, downloads via the API and via the signed url', async () => {
      const res = await upload(adminToken, PNG, `logo ${RUN}.png`, 'image/png', { entityType: 'client', entityId: clientId, folder: 'brand-assets', isClientVisible: 'true' }).expect(201);
      fileId = res.body.id;
      const row = await prisma.file.findUniqueOrThrow({ where: { id: fileId } });
      created.files.push({ id: fileId, storageKey: row.storageKey });
      expect(res.body).toMatchObject({
        name: `logo ${RUN}.png`,
        mimeType: 'image/png',
        size: PNG.length,
        entityType: 'client',
        entityId: clientId,
        folder: 'brand-assets',
        isClientVisible: true,
        uploadedBy: { id: adminId },
        url: expect.stringContaining(`/files/${fileId}/content?`),
      });
      expect(row.checksum).toHaveLength(64);
      expect(existsSync(resolve(process.cwd(), 'uploads', row.storageKey))).toBe(true);

      const list = await http().get(`${API}/files`).query({ entityType: 'client', entityId: clientId, pageSize: 100 }).set(auth(memberToken)).expect(200);
      expect(list.body.data.map((f: { id: string }) => f.id)).toEqual([fileId]);
      expect(list.body.meta.total).toBe(1);

      const dl = await http().get(`${API}/files/${fileId}/download`).set(auth(adminToken)).buffer(true).parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      }).expect(200);
      expect(Buffer.compare(dl.body as Buffer, PNG)).toBe(0);
      expect(dl.headers['content-type']).toContain('image/png');
      expect(dl.headers['content-disposition']).toContain('attachment');
      expect(dl.headers['x-content-type-options']).toBe('nosniff');

      // The DTO url works without an Authorization header; a tampered signature does not.
      const url = new URL(res.body.url as string);
      const path = `${url.pathname}${url.search}`;
      await http().get(path.replace('/api/v1', API)).expect(200);
      await http().get(path.replace(/sig=[0-9a-f]{4}/, 'sig=0000')).expect(403);
      await http().get(path.replace(/expires=\d+/, 'expires=1')).expect(403);
    });

    it('rejects bad uploads: missing file, disallowed type, mismatched content, empty file, unknown entity', async () => {
      await http().post(`${API}/files`).set(auth(adminToken)).field('entityType', 'client').field('entityId', clientId).expect(400);
      await upload(adminToken, Buffer.from('MZ'), 'evil.exe', 'application/x-msdownload').expect(415);
      await upload(adminToken, Buffer.from('<script>1</script>'), 'x.html', 'text/html').expect(415);
      await upload(adminToken, Buffer.from('%PDF-1.4'), 'fake.png', 'image/png').expect(415);
      await upload(adminToken, Buffer.alloc(0), 'empty.txt', 'text/plain').expect(400);
      await upload(adminToken, Buffer.from('hello'), 'a.txt', 'text/plain', { entityType: 'client', entityId: '00000000-0000-4000-8000-000000000000' }).expect(400);
      await upload(adminToken, Buffer.from('hello'), 'a.txt', 'text/plain', { entityType: 'nonsense', entityId: clientId }).expect(400);
      await http().post(`${API}/files`).set(auth(adminToken)).field('entityType', 'client').field('entityId', clientId).attach('file', Buffer.alloc(26 * 1024 * 1024, 1), { filename: 'big.txt', contentType: 'text/plain' }).expect(413);
    });

    it('scopes portal users to client-visible files of their own client and soft-deletes with files:delete', async () => {
      await http().get(`${API}/files`).query({ entityType: 'client', entityId: clientId }).set(auth(portalToken)).expect(200).expect((r) => expect(r.body.data).toEqual([]));
      await http().get(`${API}/files/${fileId}`).set(auth(portalToken)).expect(404);
      await upload(portalToken, Buffer.from('x'), 'a.txt', 'text/plain', { entityType: 'client', entityId: clientId }).expect(403);

      await http().delete(`${API}/files/${fileId}`).set(auth(memberToken)).expect(403);
      await http().delete(`${API}/files/${fileId}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/files/${fileId}`).set(auth(adminToken)).expect(404);
      await http().get(`${API}/files/${fileId}/download`).set(auth(adminToken)).expect(404);
      expect((await prisma.file.findUnique({ where: { id: fileId } }))?.deletedAt).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  describe('reports', () => {
    it('GET /reports/dashboard matches the web contract', async () => {
      const res = await http().get(`${API}/reports/dashboard`).set(auth(adminToken)).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['kpis', 'leadsBySource', 'myTasks', 'pipelineByStage', 'revenueLast6Months']);
      expect(Object.keys(res.body.kpis).sort()).toEqual(['activeProjects', 'openLeads', 'outstandingInvoicesInr', 'overdueTasks', 'wonThisMonthInr']);
      expect(res.body.kpis.openLeads).toBeGreaterThan(0);
      expect(res.body.kpis.activeProjects).toBeGreaterThan(0);
      expect(res.body.kpis.wonThisMonthInr).toMatch(/^\d+\.\d{2}$/);
      expect(res.body.kpis.outstandingInvoicesInr).toMatch(/^\d+\.\d{2}$/);
      expect(res.body.leadsBySource.length).toBeGreaterThan(0);
      expect(res.body.leadsBySource[0]).toEqual({ source: expect.any(String), count: expect.any(Number) });
      expect(res.body.pipelineByStage.length).toBeGreaterThan(0);
      expect(res.body.pipelineByStage[0]).toEqual({ stage: expect.any(String), valueInr: expect.stringMatching(/^\d+\.\d{2}$/), count: expect.any(Number) });
      expect(res.body.revenueLast6Months).toHaveLength(6);
      expect(res.body.revenueLast6Months[5].month).toMatch(/^[A-Z][a-z]{2} \d{4}$/);
      expect(Array.isArray(res.body.myTasks)).toBe(true);

      // A member sees their own open tasks only (the seed assigns some; ours is done/open as moved above).
      const mine = await http().get(`${API}/reports/dashboard`).set(auth(memberToken)).expect(200);
      for (const t of mine.body.myTasks) expect(t).toMatchObject({ assigneeId: memberId });
      for (const t of mine.body.myTasks) expect(t.status).not.toBe('done');
    });

    it('the open-task KPI reacts to new overdue work', async () => {
      const before = (await http().get(`${API}/reports/dashboard`).set(auth(adminToken)).expect(200)).body.kpis.overdueTasks as number;
      await createTask({ title: `Overdue ${RUN}`, dueDate: '2020-01-01T00:00:00Z' });
      const after = (await http().get(`${API}/reports/dashboard`).set(auth(adminToken)).expect(200)).body.kpis.overdueTasks as number;
      expect(after).toBe(before + 1);
    });

    it('GET /reports/sales and /reports/projects', async () => {
      const sales = await http().get(`${API}/reports/sales`).query({ from: '2020-01-01' }).set(auth(adminToken)).expect(200);
      expect(sales.body.leads.created).toBeGreaterThanOrEqual(15);
      expect(sales.body).toEqual(expect.objectContaining({ range: expect.any(Object), leadsByStatus: expect.any(Array), leadsBySource: expect.any(Array), deals: expect.any(Object), topOwners: expect.any(Array) }));
      const projects = await http().get(`${API}/reports/projects`).set(auth(adminToken)).expect(200);
      expect(projects.body.projects.total).toBeGreaterThanOrEqual(8);
      expect(projects.body.tasks.total).toBeGreaterThanOrEqual(40);
      expect(projects.body).toEqual(expect.objectContaining({ projectsByStatus: expect.any(Array), tasksByStatus: expect.any(Array), time: expect.any(Object), atRisk: expect.any(Array) }));
      await http().get(`${API}/reports/sales`).query({ from: '2026-12-01', to: '2026-01-01' }).set(auth(adminToken)).expect(400);
      await http().get(`${API}/reports/dashboard`).set(auth(portalToken)).expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('audit logs', () => {
    it('filters by entity, actor, action and date and requires audit:read', async () => {
      const taskId = created.tasks[0] as string;
      const byEntity = await http().get(`${API}/audit-logs`).query({ entityType: 'task', entityId: taskId, sort: 'createdAt' }).set(auth(adminToken)).expect(200);
      expect(byEntity.body.data.length).toBeGreaterThanOrEqual(2);
      expect(byEntity.body.data[0]).toMatchObject({ action: 'create', entityType: 'task', entityId: taskId, actorId: adminId, actor: { id: adminId, firstName: expect.any(String) } });
      expect(byEntity.body.data[0].after).toMatchObject({ title: expect.stringContaining('Wireframes') });
      expect(byEntity.body.data.every((a: { entityId: string }) => a.entityId === taskId)).toBe(true);

      const updates = await http().get(`${API}/audit-logs`).query({ entityId: taskId, action: 'update' }).set(auth(adminToken)).expect(200);
      expect(updates.body.data.every((a: { action: string }) => a.action === 'update')).toBe(true);

      const fileAudits = await http().get(`${API}/audit-logs`).query({ entityId: created.files[0]?.id, action: 'file.create,file.delete' }).set(auth(adminToken)).expect(200);
      expect(fileAudits.body.data.map((a: { action: string }) => a.action).sort()).toEqual(['file.create', 'file.delete']);

      const byActor = await http().get(`${API}/audit-logs`).query({ actorId: adminId, entityType: 'project', from: new Date(Date.now() - 3600_000).toISOString(), to: new Date(Date.now() + 3600_000).toISOString() }).set(auth(adminToken)).expect(200);
      expect(byActor.body.data.some((a: { entityId: string }) => a.entityId === projectId)).toBe(true);
      const future = await http().get(`${API}/audit-logs`).query({ from: new Date(Date.now() + 86_400_000).toISOString() }).set(auth(adminToken)).expect(200);
      expect(future.body.meta.total).toBe(0);

      const one = await http().get(`${API}/audit-logs/${byEntity.body.data[0].id}`).set(auth(adminToken)).expect(200);
      expect(one.body.id).toBe(byEntity.body.data[0].id);
      await http().get(`${API}/audit-logs`).set(auth(memberToken)).expect(403);
      await http().get(`${API}/audit-logs`).set(auth(portalToken)).expect(403);
      await http().get(`${API}/audit-logs`).query({ entityType: 'nonsense' }).set(auth(adminToken)).expect(400);
    });
  });
});
