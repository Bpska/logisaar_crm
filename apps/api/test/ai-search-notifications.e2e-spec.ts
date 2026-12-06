import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { NotificationDigestService } from '../src/modules/notifications/notification-digest.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);
const TAG = `zq${RUN}`; // unique search token for rows this spec creates

/** AI assistant (module 13), global search and notification preferences/digests (module 14). */
describe('AI assistant, search & notification preferences (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;
  let memberToken: string;
  let memberId: string;
  let portalToken: string;
  let portalClientId: string;
  const startedAt = new Date();

  const created = { clients: [] as string[], projects: [] as string[], tasks: [] as string[], invoices: [] as string[] };
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).send({ email, password }).expect(200);
    return res.body as { accessToken: string; user: { id: string } };
  }
  const aiLogCount = () => prisma.aiCallLog.count({ where: { userId: { in: [adminId, memberId] }, createdAt: { gte: startedAt } } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);
    const admin = await login('admin@logisaar.in', 'Admin@123');
    adminToken = admin.accessToken;
    adminId = admin.user.id;
    const member = await login('subham@logisaar.in', 'Staff@123');
    memberToken = member.accessToken;
    memberId = member.user.id;
    portalToken = (await login('portal@client-demo.in', 'Client@123')).accessToken;
    portalClientId = (await prisma.user.findFirstOrThrow({ where: { email: 'portal@client-demo.in' }, select: { clientId: true } })).clientId!;
  });

  afterAll(async () => {
    if (prisma) {
      const ids = [...created.clients, ...created.projects, ...created.tasks, ...created.invoices];
      await prisma.task.deleteMany({ where: { OR: [{ id: { in: created.tasks } }, { projectId: { in: created.projects } }] } });
      await prisma.invoice.deleteMany({ where: { id: { in: created.invoices } } });
      await prisma.projectMember.deleteMany({ where: { projectId: { in: created.projects } } });
      await prisma.project.deleteMany({ where: { id: { in: created.projects } } });
      await prisma.notification.deleteMany({ where: { OR: [{ entityId: { in: ids } }, { userId: { in: [adminId, memberId] }, title: { contains: RUN } }] } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: ids } } });
      await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: { in: ids } }, { action: 'notification_preferences.update', createdAt: { gte: startedAt } }] } });
      await prisma.client.deleteMany({ where: { id: { in: created.clients } } });
      await prisma.notificationPreference.deleteMany({ where: { userId: { in: [adminId, memberId] } } });
      await prisma.aiCallLog.deleteMany({ where: { userId: { in: [adminId, memberId] }, createdAt: { gte: startedAt } } });
    }
    await app?.close();
  });

  // -------------------------------------------------------------------------
  // AI assistant
  // -------------------------------------------------------------------------
  describe('AI assistant', () => {
    it('summarize-client returns a logged draft and sends nothing', async () => {
      const before = await aiLogCount();
      const msgsBefore = await prisma.message.count({ where: { conversation: { clientId: portalClientId } } });
      const res = await http().post(`${API}/ai/summarize-client/${portalClientId}`).set(auth(adminToken)).send({}).expect(200);
      expect(res.body).toMatchObject({ provider: 'stub', model: 'stub', callLogId: expect.any(String) });
      expect(res.body.draft).toMatch(/^Summary for /);
      expect(await aiLogCount()).toBe(before + 1);
      const log = await prisma.aiCallLog.findUniqueOrThrow({ where: { id: res.body.callLogId } });
      expect(log).toMatchObject({ method: 'summarizeClient', provider: 'stub', model: 'stub', userId: adminId });
      expect(log.prompt).toMatchObject({ entityType: 'client', entityId: portalClientId });
      expect(await prisma.message.count({ where: { conversation: { clientId: portalClientId } } })).toBe(msgsBefore);
    });

    it('draft-reply drafts from the thread without sending', async () => {
      const conv = await prisma.conversation.findFirstOrThrow({ where: { deletedAt: null, messages: { some: { direction: 'inbound' } } }, select: { id: true, channel: true } });
      const msgs = await prisma.message.count({ where: { conversationId: conv.id } });
      const res = await http().post(`${API}/ai/draft-reply`).set(auth(adminToken)).send({ conversationId: conv.id, tone: 'formal' }).expect(200);
      expect(res.body).toMatchObject({ conversationId: conv.id, channel: conv.channel, tone: 'formal', draft: expect.any(String) });
      expect(await prisma.message.count({ where: { conversationId: conv.id } })).toBe(msgs);
      await http().post(`${API}/ai/draft-reply`).set(auth(adminToken)).send({ conversationId: conv.id, tone: 'rude' }).expect(400);
    });

    it('draft-proposal-text works from a proposal or a deal, and needs exactly one', async () => {
      const proposal = await prisma.proposal.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } });
      const deal = await prisma.deal.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } });
      const p = await http().post(`${API}/ai/draft-proposal-text`).set(auth(adminToken)).send({ proposalId: proposal.id }).expect(200);
      expect(p.body.draft).toMatch(/^Dear /);
      const d = await http().post(`${API}/ai/draft-proposal-text`).set(auth(adminToken)).send({ dealId: deal.id }).expect(200);
      expect(d.body.draft).toMatch(/We are pleased to propose/);
      await http().post(`${API}/ai/draft-proposal-text`).set(auth(adminToken)).send({}).expect(400);
    });

    it('score-lead suggests a score but never overwrites leads.score; PATCH /leads/:id applies it', async () => {
      const lead = await prisma.lead.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true, score: true } });
      const res = await http().post(`${API}/ai/score-lead/${lead.id}`).set(auth(adminToken)).expect(200);
      expect(res.body).toMatchObject({ leadId: lead.id, currentScore: lead.score, suggestedScore: expect.any(Number), rationale: expect.any(Array) });
      expect(res.body.apply).toEqual({ method: 'PATCH', path: `/leads/${lead.id}`, body: { score: res.body.suggestedScore } });
      expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).score).toBe(lead.score);
      // The explicit human approval step (then restore).
      const applied = await http().patch(`${API}${res.body.apply.path}`).set(auth(adminToken)).send(res.body.apply.body).expect(200);
      expect(applied.body.score).toBe(res.body.suggestedScore);
      await http().patch(`${API}/leads/${lead.id}`).set(auth(adminToken)).send({ score: lead.score }).expect(200);
    });

    it('next-best-action for lead / client / deal; unknown entity type is 400', async () => {
      const lead = await prisma.lead.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } });
      const deal = await prisma.deal.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } });
      for (const [type, id] of [['lead', lead.id], ['client', portalClientId], ['deal', deal.id]] as const) {
        const res = await http().post(`${API}/ai/next-best-action/${type}/${id}`).set(auth(adminToken)).expect(200);
        expect(res.body).toMatchObject({ entityType: type, entityId: id, action: expect.any(String) });
      }
      await http().post(`${API}/ai/next-best-action/invoice/${lead.id}`).set(auth(adminToken)).expect(400);
      await http().post(`${API}/ai/next-best-action/lead/00000000-0000-4000-8000-000000000000`).set(auth(adminToken)).expect(404);
    });

    it('extract-tasks suggests; apply (ai:write + tasks:write) creates real tasks', async () => {
      const client = await http().post(`${API}/clients`).set(auth(adminToken)).send({ name: `E2E AI Client ${RUN}` }).expect(201);
      created.clients.push(client.body.id);
      const project = await http().post(`${API}/projects`).set(auth(adminToken)).send({ name: `E2E AI Project ${RUN}`, clientId: client.body.id }).expect(201);
      created.projects.push(project.body.id);

      const tasksBefore = await prisma.task.count({ where: { projectId: project.body.id } });
      const res = await http()
        .post(`${API}/ai/extract-tasks`)
        .set(auth(adminToken))
        .send({ projectId: project.body.id, notes: `- Rohit: send wireframes ${RUN} by Friday\n- @subham fix login ${RUN}\n\n` })
        .expect(200);
      expect(res.body.tasks).toEqual([
        { title: `Send wireframes ${RUN}`, assigneeHint: 'Rohit', dueHint: 'Friday' },
        { title: `Fix login ${RUN}`, assigneeHint: 'subham' },
      ]);
      expect(await prisma.task.count({ where: { projectId: project.body.id } })).toBe(tasksBefore); // nothing created yet

      const body = { projectId: project.body.id, tasks: [{ title: res.body.tasks[0].title }, { title: res.body.tasks[1].title, assigneeId: memberId }] };
      await http().post(`${API}/ai/extract-tasks/apply`).set(auth(memberToken)).send(body).expect(403); // member: ai:read only
      const applied = await http().post(`${API}/ai/extract-tasks/apply`).set(auth(adminToken)).send(body).expect(201);
      expect(applied.body).toHaveLength(2);
      created.tasks.push(...applied.body.map((t: { id: string }) => t.id));
      expect(applied.body[1]).toMatchObject({ title: `Fix login ${RUN}`, projectId: project.body.id, labels: ['ai-extracted'] });
      expect(await prisma.task.count({ where: { projectId: project.body.id } })).toBe(tasksBefore + 2);
      await http().post(`${API}/ai/extract-tasks/apply`).set(auth(adminToken)).send({ projectId: project.body.id, tasks: [] }).expect(400);
    });

    it('requires ai permissions and rejects portal users', async () => {
      await http().post(`${API}/ai/summarize-client/${portalClientId}`).set(auth(portalToken)).send({}).expect(403);
      await http().post(`${API}/ai/extract-tasks`).set(auth(portalToken)).send({ notes: 'x' }).expect(403);
      // member holds ai:read + tasks:read
      await http().post(`${API}/ai/extract-tasks`).set(auth(memberToken)).send({ notes: 'review' }).expect(200);
      await http().post(`${API}/ai/score-lead/00000000-0000-4000-8000-000000000000`).expect(401);
    });
  });

  // -------------------------------------------------------------------------
  // Global search
  // -------------------------------------------------------------------------
  describe('GET /search', () => {
    let otherProjectId: string;
    let ownProjectId: string;

    beforeAll(async () => {
      const other = await http().post(`${API}/clients`).set(auth(adminToken)).send({ name: `Search Other ${TAG}`, email: `${TAG}@other.test` }).expect(201);
      created.clients.push(other.body.id);
      const p1 = await http().post(`${API}/projects`).set(auth(adminToken)).send({ name: `Search Proj ${TAG}`, clientId: other.body.id }).expect(201);
      otherProjectId = p1.body.id;
      created.projects.push(otherProjectId);
      const p2 = await http().post(`${API}/projects`).set(auth(adminToken)).send({ name: `Portal Proj ${TAG}`, clientId: portalClientId }).expect(201);
      ownProjectId = p2.body.id;
      created.projects.push(ownProjectId);
      const t = await http().post(`${API}/tasks`).set(auth(adminToken)).send({ title: `Search Task ${TAG}`, projectId: otherProjectId }).expect(201);
      created.tasks.push(t.body.id);
    });

    it('returns grouped, deep-linkable results for staff', async () => {
      const res = await http().get(`${API}/search`).query({ q: TAG }).set(auth(adminToken)).expect(200);
      expect(res.body.q).toBe(TAG);
      const byType = Object.fromEntries((res.body.groups as { type: string; items: { id: string; url: string; title: string }[] }[]).map((g) => [g.type, g.items]));
      expect(Object.keys(byType)).toEqual(['client', 'project', 'task']);
      expect(byType.client![0]).toMatchObject({ type: 'client', title: `Search Other ${TAG}`, url: `/clients/${created.clients.at(-1)}` });
      expect(byType.project!.map((i) => i.id).sort()).toEqual([otherProjectId, ownProjectId].sort());
      expect(byType.task![0]!.url).toBe(`/projects/${otherProjectId}?task=${created.tasks.at(-1)}`);
      expect(res.body.total).toBe(4);
    });

    it('limit and types narrow the result; short queries return nothing', async () => {
      const res = await http().get(`${API}/search`).query({ q: TAG, limit: 1, types: 'project' }).set(auth(adminToken)).expect(200);
      expect(res.body.groups).toHaveLength(1);
      expect(res.body.groups[0].items).toHaveLength(1);
      expect((await http().get(`${API}/search`).query({ q: 'z' }).set(auth(adminToken)).expect(200)).body).toEqual({ q: 'z', total: 0, groups: [] });
      await http().get(`${API}/search`).query({ q: TAG, limit: 500 }).set(auth(adminToken)).expect(400);
      await http().get(`${API}/search`).query({ q: TAG, types: 'users' }).set(auth(adminToken)).expect(400);
    });

    it('finds seeded leads, invoices and messages too', async () => {
      const lead = await prisma.lead.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true, name: true } });
      const leadRes = await http().get(`${API}/search`).query({ q: lead.name, types: 'lead' }).set(auth(adminToken)).expect(200);
      expect(leadRes.body.groups[0].items.map((i: { id: string }) => i.id)).toContain(lead.id);
      const inv = await prisma.invoice.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true, invoiceNumber: true } });
      const invRes = await http().get(`${API}/search`).query({ q: inv.invoiceNumber, types: 'invoice' }).set(auth(adminToken)).expect(200);
      expect(invRes.body.groups[0].items[0]).toMatchObject({ id: inv.id, url: `/invoices/${inv.id}` });
      const msg = await prisma.message.findFirstOrThrow({ where: { deletedAt: null, subject: { not: null } }, select: { id: true, subject: true, conversationId: true } });
      const msgRes = await http().get(`${API}/search`).query({ q: msg.subject!, types: 'message', limit: 20 }).set(auth(adminToken)).expect(200);
      expect(msgRes.body.groups[0].items.map((i: { url: string }) => i.url)).toContain(`/inbox?conversation=${msg.conversationId}`);
    });

    it("portal users only see their own client's visible rows, never staff entities", async () => {
      const res = await http().get(`${API}/search`).query({ q: TAG }).set(auth(portalToken)).expect(200);
      const items = (res.body.groups as { type: string; items: { id: string; url: string }[] }[]).flatMap((g) => g.items.map((i) => ({ ...i, type: g.type })));
      expect(items).toEqual([expect.objectContaining({ id: ownProjectId, type: 'project', url: '/portal' })]);
      expect(items.map((i) => i.id)).not.toContain(otherProjectId);
      // A staff-only entity type is silently skipped, not an error.
      const clients = await http().get(`${API}/search`).query({ q: TAG, types: 'client' }).set(auth(portalToken)).expect(200);
      expect(clients.body.groups).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // Notification preferences + digest
  // -------------------------------------------------------------------------
  describe('notification preferences', () => {
    it('GET returns channel defaults (in-app on, others off)', async () => {
      const res = await http().get(`${API}/notifications/preferences`).set(auth(memberToken)).expect(200);
      expect(res.body.channels).toEqual([
        { channel: 'in_app', notificationType: 'all', enabled: true, digestFrequency: 'immediate' },
        { channel: 'email', notificationType: 'all', enabled: false, digestFrequency: 'off' },
        { channel: 'whatsapp', notificationType: 'all', enabled: false, digestFrequency: 'off' },
        { channel: 'push', notificationType: 'all', enabled: false, digestFrequency: 'off' },
      ]);
      expect(res.body.overrides).toEqual([]);
    });

    it('PUT replaces the set per user and validates input', async () => {
      const body = {
        preferences: [
          { channel: 'email', notificationType: 'all', enabled: true, digestFrequency: 'daily' },
          { channel: 'email', notificationType: 'invoice_paid', enabled: true, digestFrequency: 'immediate' },
        ],
      };
      const res = await http().put(`${API}/notifications/preferences`).set(auth(memberToken)).send(body).expect(200);
      expect(res.body.channels[1]).toEqual({ channel: 'email', notificationType: 'all', enabled: true, digestFrequency: 'daily' });
      expect(res.body.overrides).toEqual([body.preferences[1]]);
      // per-user: admin is unaffected
      expect((await http().get(`${API}/notifications/preferences`).set(auth(adminToken)).expect(200)).body.channels[1].enabled).toBe(false);
      // dropping the override reverts it
      const res2 = await http().put(`${API}/notifications/preferences`).set(auth(memberToken)).send({ preferences: [body.preferences[0]] }).expect(200);
      expect(res2.body.overrides).toEqual([]);
      await http().put(`${API}/notifications/preferences`).set(auth(memberToken)).send({ preferences: [{ channel: 'sms', notificationType: 'all', enabled: true, digestFrequency: 'daily' }] }).expect(400);
      await http().put(`${API}/notifications/preferences`).set(auth(memberToken)).send({ preferences: [{ channel: 'email', notificationType: 'nope', enabled: true, digestFrequency: 'daily' }] }).expect(400);
    });

    it('the daily digest batches unread notifications once and stamps digestedAt', async () => {
      const notifications = app.get(NotificationsService);
      const digest = app.get(NotificationDigestService);
      const orgId = (await prisma.user.findUniqueOrThrow({ where: { id: memberId }, select: { organizationId: true } })).organizationId;
      // Member is on email=daily (previous test). In-app rows are still created.
      await prisma.notificationPreference.updateMany({ where: { userId: memberId }, data: { lastDigestAt: null } });
      const a = await notifications.create({ organizationId: orgId, userId: memberId, type: 'task_assigned', title: `Digest A ${RUN}` });
      const b = await notifications.create({ organizationId: orgId, userId: memberId, type: 'mention', title: `Digest B ${RUN}` });
      expect(await digest.runForUser(orgId, memberId, 'daily')).toBeGreaterThanOrEqual(2);
      const rows = await prisma.notification.findMany({ where: { id: { in: [a.id, b.id] } } });
      expect(rows.every((r) => r.digestedAt !== null)).toBe(true);
      // Not due again within the period.
      expect(await digest.runForUser(orgId, memberId, 'daily')).toBe(0);
      const list = await http().get(`${API}/notifications`).query({ unread: true }).set(auth(memberToken)).expect(200);
      expect(list.body.data.find((n: { id: string }) => n.id === a.id)?.digestedAt).toEqual(expect.any(String));
      // Weekly cadence has no recipients for this user.
      expect(await digest.runForUser(orgId, memberId, 'weekly')).toBe(0);
    });
  });
});
