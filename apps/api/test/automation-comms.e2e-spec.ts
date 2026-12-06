import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { CampaignsService } from '../src/modules/campaigns/campaigns.service';
import { ScheduledMessagesService } from '../src/modules/scheduled-messages/scheduled-messages.service';

/**
 * Automations, campaigns, scheduled messages, notes, tags, custom fields and the WhatsApp webhook.
 * Run against a SEPARATE seeded database, e.g.
 *   DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm_c?schema=public pnpm --filter api test:e2e automation-comms
 */
const API = '/api/v1';
const RUN = Date.now().toString(36);
const APP_SECRET = 'e2e-app-secret';
const VERIFY_TOKEN = 'e2e-verify-token';

describe('Automations, campaigns, scheduled messages, notes, tags, custom fields, WhatsApp webhook (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let memberToken: string;
  let orgId: string;
  let adminId: string;

  const created = {
    leads: [] as string[],
    notes: [] as string[],
    tags: [] as string[],
    fields: [] as string[],
    automations: [] as string[],
    campaigns: [] as string[],
    scheduled: [] as string[],
    templates: [] as string[],
    waTemplates: [] as string[],
    conversations: [] as string[],
    wamids: [] as string[],
  };

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function eventually<T>(fn: () => Promise<T | null | undefined | false>, what: string, timeoutMs = 15_000): Promise<T> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
      await sleep(100);
    }
  }
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).send({ email, password }).expect(200);
    return res.body as { accessToken: string; user: { id: string } };
  }
  async function createLead(body: Record<string, unknown> = {}) {
    const res = await http()
      .post(`${API}/leads`)
      .set(auth(adminToken))
      .send({ name: `E2E Lead ${RUN}`, companyName: `E2E Co ${RUN}-${created.leads.length}`, source: 'referral', email: `lead${created.leads.length}.${RUN}@example.com`, ...body })
      .expect(201);
    created.leads.push(res.body.id);
    return res.body as { id: string; ownerId: string | null; [k: string]: unknown };
  }
  const signed = (payload: unknown, secret = APP_SECRET) => {
    const raw = JSON.stringify(payload);
    return { raw, sig: `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}` };
  };
  const postWebhook = (payload: unknown, opts: { secret?: string; header?: string | null } = {}) => {
    const { raw, sig } = signed(payload, opts.secret);
    const req = http().post(`${API}/webhooks/whatsapp`).set('Content-Type', 'application/json');
    if (opts.header !== null) req.set('X-Hub-Signature-256', opts.header ?? sig);
    return req.send(raw);
  };

  beforeAll(async () => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
    process.env.WHATSAPP_VERIFY_TOKEN = VERIFY_TOKEN;
    process.env.WHATSAPP_PHONE_NUMBER_ID = `E2E-PN-${RUN}`;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
    configureApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);
    const admin = await login('admin@logisaar.in', 'Admin@123');
    adminToken = admin.accessToken;
    adminId = admin.user.id;
    memberToken = (await login('subham@logisaar.in', 'Staff@123')).accessToken;
    orgId = (await prisma.user.findFirstOrThrow({ where: { id: adminId } })).organizationId;
  });

  afterAll(async () => {
    if (prisma) {
      const leadIds = created.leads;
      const convIds = [...created.conversations, ...(await prisma.conversation.findMany({ where: { leadId: { in: leadIds } }, select: { id: true } })).map((c) => c.id)];
      const entityIds = [...leadIds, ...created.campaigns, ...created.automations, ...convIds];
      await prisma.automationRun.deleteMany({ where: { automationId: { in: created.automations } } });
      await prisma.automation.deleteMany({ where: { id: { in: created.automations } } });
      await prisma.task.deleteMany({ where: { title: { contains: RUN } } });
      await prisma.campaignRecipient.deleteMany({ where: { campaignId: { in: created.campaigns } } });
      await prisma.scheduledMessage.deleteMany({ where: { id: { in: created.scheduled } } });
      await prisma.message.deleteMany({ where: { OR: [{ conversationId: { in: convIds } }, { campaignId: { in: created.campaigns } }] } });
      await prisma.campaign.deleteMany({ where: { id: { in: created.campaigns } } });
      await prisma.conversation.deleteMany({ where: { id: { in: convIds } } });
      await prisma.emailTemplate.deleteMany({ where: { id: { in: created.templates } } });
      await prisma.whatsappTemplate.deleteMany({ where: { id: { in: created.waTemplates } } });
      await prisma.note.deleteMany({ where: { id: { in: created.notes } } });
      await prisma.taggable.deleteMany({ where: { tagId: { in: created.tags } } });
      await prisma.tag.deleteMany({ where: { OR: [{ id: { in: created.tags } }, { name: { contains: RUN } }] } });
      await prisma.customFieldValue.deleteMany({ where: { customFieldId: { in: created.fields } } });
      await prisma.customField.deleteMany({ where: { OR: [{ id: { in: created.fields } }, { key: { contains: RUN.replace(/[^a-z0-9]/g, '') } }] } });
      await prisma.webhookLog.deleteMany({ where: { eventId: { in: created.wamids } } });
      await prisma.notification.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.lead.deleteMany({ where: { id: { in: leadIds } } });
    }
    await app?.close();
  });

  // ---------------------------------------------------------------------------
  describe('permissions', () => {
    it('requires authentication and the seeded permission names', async () => {
      await http().get(`${API}/automations`).expect(401);
      await http().get(`${API}/campaigns`).expect(401);
      await http().get(`${API}/scheduled-messages`).expect(401);
      await http().get(`${API}/notes`).expect(401);
      // member role: read-only on automations/campaigns, no settings, but notes:write and comms:write
      await http().get(`${API}/automations`).set(auth(memberToken)).expect(200);
      await http().post(`${API}/automations`).set(auth(memberToken)).send({ name: 'x', trigger: 'lead_created', actions: [{ type: 'notify', params: { title: 't' } }] }).expect(403);
      await http().post(`${API}/campaigns`).set(auth(memberToken)).send({ name: 'x', channel: 'email', audienceFilter: { entity: 'lead' } }).expect(403);
      await http().delete(`${API}/scheduled-messages/00000000-0000-4000-8000-000000000000`).set(auth(memberToken)).expect(403);
      await http().get(`${API}/notes`).set(auth(memberToken)).expect(200);
    });
  });

  // ---------------------------------------------------------------------------
  describe('notes', () => {
    let leadId: string;
    let noteId: string;
    beforeAll(async () => {
      leadId = (await createLead()).id;
    });

    it('creates polymorphic notes, validating the entity exists in the organization', async () => {
      const res = await http().post(`${API}/notes`).set(auth(adminToken)).send({ entityType: 'lead', entityId: leadId, body: `First note ${RUN}` }).expect(201);
      noteId = res.body.id;
      created.notes.push(noteId);
      expect(res.body).toMatchObject({ entityType: 'lead', entityId: leadId, body: `First note ${RUN}`, isPinned: false, isClientVisible: false });
      expect(res.body.author).toMatchObject({ email: 'admin@logisaar.in' });

      const missing = await http().post(`${API}/notes`).set(auth(adminToken)).send({ entityType: 'lead', entityId: '00000000-0000-4000-8000-000000000000', body: 'x' }).expect(400);
      expect(missing.body.details).toMatchObject({ field: 'entityId' });
      await http().post(`${API}/notes`).set(auth(adminToken)).send({ entityType: 'banana', entityId: leadId, body: 'x' }).expect(400);
      await http().post(`${API}/notes`).set(auth(adminToken)).send({ entityType: 'lead', entityId: leadId, body: '' }).expect(400);
    });

    it('lists by entity, pinned first, and filters', async () => {
      const pinned = await http().post(`${API}/notes`).set(auth(memberToken)).send({ entityType: 'lead', entityId: leadId, body: 'Pinned by member', isPinned: true }).expect(201);
      created.notes.push(pinned.body.id);
      const list = await http().get(`${API}/notes`).query({ entityType: 'lead', entityId: leadId }).set(auth(adminToken)).expect(200);
      expect(list.body.meta).toMatchObject({ total: 2, page: 1 });
      expect(list.body.data[0].id).toBe(pinned.body.id);
      const search = await http().get(`${API}/notes`).query({ entityId: leadId, q: 'First note' }).set(auth(adminToken)).expect(200);
      expect(search.body.data.map((n: { id: string }) => n.id)).toEqual([noteId]);
    });

    it('lets only the author (or a moderator with notes:delete) change a note', async () => {
      await http().patch(`${API}/notes/${noteId}`).set(auth(memberToken)).send({ body: 'hijack' }).expect(403);
      await http().delete(`${API}/notes/${noteId}`).set(auth(memberToken)).expect(403);
      const ok = await http().patch(`${API}/notes/${noteId}`).set(auth(adminToken)).send({ body: 'Edited', isPinned: true }).expect(200);
      expect(ok.body).toMatchObject({ body: 'Edited', isPinned: true });
      await http().delete(`${API}/notes/${noteId}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/notes/${noteId}`).set(auth(adminToken)).expect(404);
    });

    it('audits mutations', async () => {
      const logs = await prisma.auditLog.findMany({ where: { entityId: noteId } });
      expect(logs.map((l) => l.action).sort()).toEqual(['note.create', 'note.delete', 'note.update']);
    });
  });

  // ---------------------------------------------------------------------------
  describe('tags', () => {
    let leadId: string;
    let tagId: string;
    const tagName = `VIP ${RUN}`;
    beforeAll(async () => {
      leadId = (await createLead()).id;
    });

    it('creates, rejects duplicate names (case-insensitive) and validates color', async () => {
      const res = await http().post(`${API}/tags`).set(auth(adminToken)).send({ name: tagName, color: '#2563eb' }).expect(201);
      tagId = res.body.id;
      created.tags.push(tagId);
      expect(res.body).toMatchObject({ name: tagName, color: '#2563eb', usageCount: 0 });
      await http().post(`${API}/tags`).set(auth(adminToken)).send({ name: tagName.toLowerCase() }).expect(409);
      await http().post(`${API}/tags`).set(auth(adminToken)).send({ name: `Bad ${RUN}`, color: 'blue' }).expect(400);
    });

    it('attaches idempotently, lists by entity and counts usage', async () => {
      const first = await http().post(`${API}/tags/${tagId}/attach`).set(auth(memberToken)).send({ entityType: 'lead', entityId: leadId }).expect(200);
      expect(first.body).toMatchObject({ tagId, entityType: 'lead', entityId: leadId, changed: true });
      const again = await http().post(`${API}/tags/${tagId}/attach`).set(auth(memberToken)).send({ entityType: 'lead', entityId: leadId }).expect(200);
      expect(again.body.changed).toBe(false);
      await http().post(`${API}/tags/${tagId}/attach`).set(auth(adminToken)).send({ entityType: 'lead', entityId: '00000000-0000-4000-8000-000000000000' }).expect(400);

      const byEntity = await http().get(`${API}/tags/by-entity`).query({ entityType: 'lead', entityId: leadId }).set(auth(adminToken)).expect(200);
      expect(byEntity.body).toHaveLength(1);
      expect(byEntity.body[0]).toMatchObject({ id: tagId, usageCount: 1 });
      const list = await http().get(`${API}/tags`).query({ q: RUN }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((t: { id: string }) => t.id)).toContain(tagId);
    });

    it('detaches idempotently and re-attaches (revives the soft-deleted link)', async () => {
      const d1 = await http().post(`${API}/tags/${tagId}/detach`).set(auth(adminToken)).send({ entityType: 'lead', entityId: leadId }).expect(200);
      expect(d1.body.changed).toBe(true);
      const d2 = await http().post(`${API}/tags/${tagId}/detach`).set(auth(adminToken)).send({ entityType: 'lead', entityId: leadId }).expect(200);
      expect(d2.body.changed).toBe(false);
      expect((await http().get(`${API}/tags/by-entity`).query({ entityType: 'lead', entityId: leadId }).set(auth(adminToken)).expect(200)).body).toHaveLength(0);
      const re = await http().post(`${API}/tags/${tagId}/attach`).set(auth(adminToken)).send({ entityType: 'lead', entityId: leadId }).expect(200);
      expect(re.body.changed).toBe(true);
    });

    it('soft-deletes a tag with its links; the name can be reused afterwards', async () => {
      await http().delete(`${API}/tags/${tagId}`).set(auth(memberToken)).expect(403); // needs notes:delete
      await http().delete(`${API}/tags/${tagId}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/tags/${tagId}`).set(auth(adminToken)).expect(404);
      expect((await http().get(`${API}/tags/by-entity`).query({ entityType: 'lead', entityId: leadId }).set(auth(adminToken)).expect(200)).body).toHaveLength(0);
      const revived = await http().post(`${API}/tags`).set(auth(adminToken)).send({ name: tagName, color: '#16a34a' }).expect(201);
      expect(revived.body).toMatchObject({ id: tagId, color: '#16a34a', usageCount: 0 });
    });
  });

  // ---------------------------------------------------------------------------
  describe('custom fields', () => {
    let leadId: string;
    const key = (k: string) => `${k}_${RUN.replace(/[^a-z0-9]/g, '')}`;
    let budgetId: string;
    beforeAll(async () => {
      leadId = (await createLead()).id;
    });

    it('manages definitions (settings permissions) with validation', async () => {
      const select = await http()
        .post(`${API}/custom-fields`)
        .set(auth(adminToken))
        .send({ entityType: 'lead', key: key('budget'), label: 'Budget range', fieldType: 'select', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], position: 1 })
        .expect(201);
      budgetId = select.body.id;
      created.fields.push(budgetId);
      const num = await http().post(`${API}/custom-fields`).set(auth(adminToken)).send({ entityType: 'lead', key: key('headcount'), label: 'Headcount', fieldType: 'number', position: 2 }).expect(201);
      const bool = await http().post(`${API}/custom-fields`).set(auth(adminToken)).send({ entityType: 'lead', key: key('gst'), label: 'GST registered', fieldType: 'boolean', isRequired: true, position: 3 }).expect(201);
      created.fields.push(num.body.id, bool.body.id);

      await http().post(`${API}/custom-fields`).set(auth(adminToken)).send({ entityType: 'lead', key: key('budget'), label: 'Dupe', fieldType: 'text' }).expect(409);
      await http().post(`${API}/custom-fields`).set(auth(adminToken)).send({ entityType: 'lead', key: 'Bad Key', label: 'x', fieldType: 'text' }).expect(400);
      await http().post(`${API}/custom-fields`).set(auth(adminToken)).send({ entityType: 'lead', key: key('nooptions'), label: 'x', fieldType: 'select' }).expect(400);
      await http().post(`${API}/custom-fields`).set(auth(memberToken)).send({ entityType: 'lead', key: key('nope'), label: 'x', fieldType: 'text' }).expect(403);

      const list = await http().get(`${API}/custom-fields`).query({ entityType: 'lead', q: RUN.replace(/[^a-z0-9]/g, '') }).set(auth(memberToken)).expect(200);
      expect(list.body.data.map((f: { key: string }) => f.key)).toEqual([key('budget'), key('headcount'), key('gst')]);
    });

    it('PUT values validates types, merges, and GET returns every defined field', async () => {
      const bad = await http()
        .put(`${API}/custom-fields/values/lead/${leadId}`)
        .set(auth(adminToken))
        .send({ values: { [key('budget')]: 'medium', [key('headcount')]: 'many', unknown_key: 1 } })
        .expect(400);
      expect(bad.body.details).toEqual(expect.arrayContaining([expect.objectContaining({ field: key('budget') }), expect.objectContaining({ field: key('headcount') }), expect.objectContaining({ field: 'unknown_key' })]));

      const ok = await http()
        .put(`${API}/custom-fields/values/lead/${leadId}`)
        .set(auth(memberToken))
        .send({ values: { [key('budget')]: 'high', [key('headcount')]: '25', [key('gst')]: true } })
        .expect(200);
      expect(ok.body.values).toMatchObject({ [key('budget')]: 'high', [key('headcount')]: 25, [key('gst')]: true });

      // merge: only the given key changes
      await http().put(`${API}/custom-fields/values/lead/${leadId}`).set(auth(adminToken)).send({ values: { [key('budget')]: 'low' } }).expect(200);
      const got = await http().get(`${API}/custom-fields/values/lead/${leadId}`).set(auth(adminToken)).expect(200);
      expect(got.body.values).toMatchObject({ [key('budget')]: 'low', [key('headcount')]: 25, [key('gst')]: true });
      expect(got.body.fields.map((f: { key: string }) => f.key)).toEqual(expect.arrayContaining([key('budget'), key('headcount'), key('gst')]));
      expect(got.body.values).toHaveProperty('budget_range', null); // seeded definition, unset for this lead
    });

    it('clears optional values with null, refuses to clear required ones, checks the record exists', async () => {
      const cleared = await http().put(`${API}/custom-fields/values/lead/${leadId}`).set(auth(adminToken)).send({ values: { [key('headcount')]: null } }).expect(200);
      expect(cleared.body.values[key('headcount')]).toBeNull();
      await http().put(`${API}/custom-fields/values/lead/${leadId}`).set(auth(adminToken)).send({ values: { [key('gst')]: null } }).expect(400);
      // re-set after a clear revives the soft-deleted value row
      const again = await http().put(`${API}/custom-fields/values/lead/${leadId}`).set(auth(adminToken)).send({ values: { [key('headcount')]: 40 } }).expect(200);
      expect(again.body.values[key('headcount')]).toBe(40);
      await http().get(`${API}/custom-fields/values/lead/00000000-0000-4000-8000-000000000000`).set(auth(adminToken)).expect(400);
      await http().get(`${API}/custom-fields/values/banana/${leadId}`).set(auth(adminToken)).expect(400);
    });

    it('updates label/options but not the key or type, and soft-deletes with its values', async () => {
      const up = await http().patch(`${API}/custom-fields/${budgetId}`).set(auth(adminToken)).send({ label: 'Budget', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }, { value: 'mid', label: 'Mid' }] }).expect(200);
      expect(up.body).toMatchObject({ label: 'Budget', fieldType: 'select' });
      expect(up.body.options).toHaveLength(3);
      await http().patch(`${API}/custom-fields/${budgetId}`).set(auth(adminToken)).send({ key: 'other' }).expect(400); // whitelisted away -> forbidden property
      await http().delete(`${API}/custom-fields/${budgetId}`).set(auth(adminToken)).expect(204);
      const got = await http().get(`${API}/custom-fields/values/lead/${leadId}`).set(auth(adminToken)).expect(200);
      expect(got.body.values).not.toHaveProperty(key('budget'));
    });
  });

  // ---------------------------------------------------------------------------
  describe('automations', () => {
    let automationId: string;
    const marker = `Auto ${RUN}`;
    const managers = ['ananya@logisaar.in', 'rohit@logisaar.in'];
    let managerIds: string[];

    async function runsOf(id: string, status?: string) {
      const res = await http().get(`${API}/automations/${id}/runs`).query({ pageSize: 100, ...(status ? { status } : {}) }).set(auth(adminToken)).expect(200);
      return res.body.data as { id: string; status: string; entityId: string; error: string | null; result: Record<string, unknown> | null }[];
    }

    beforeAll(async () => {
      managerIds = (await prisma.user.findMany({ where: { email: { in: managers } }, orderBy: { id: 'asc' } })).map((u) => u.id);
    });

    it('validates definitions', async () => {
      const base = { name: 'Bad', trigger: 'lead_created', actions: [{ type: 'notify', params: { title: 'x' } }] };
      await http().post(`${API}/automations`).set(auth(adminToken)).send({ ...base, conditions: { all: [{ field: 'x', op: 'like', value: 1 }] } }).expect(400);
      await http().post(`${API}/automations`).set(auth(adminToken)).send({ ...base, actions: [] }).expect(400);
      await http().post(`${API}/automations`).set(auth(adminToken)).send({ ...base, actions: [{ type: 'explode' }] }).expect(400);
      await http().post(`${API}/automations`).set(auth(adminToken)).send({ ...base, actions: [{ type: 'send_email', params: {} }] }).expect(400);
      await http().post(`${API}/automations`).set(auth(adminToken)).send({ ...base, trigger: 'nope' }).expect(400);
    });

    it('CRUD with audit trail', async () => {
      const res = await http()
        .post(`${API}/automations`)
        .set(auth(adminToken))
        .send({
          name: marker,
          description: 'Round-robin new website leads and follow up',
          trigger: 'lead_created',
          conditions: { all: [{ field: 'companyName', op: 'contains', value: RUN }, { field: 'source', op: 'in', value: ['website', 'referral'] }] },
          actions: [
            { type: 'assign_owner', params: { role: 'manager' } },
            { type: 'create_task', params: { title: `Call {{entity.name}} ${RUN}`, priority: 'high', dueInDays: 1, assignee: 'owner' } },
            { type: 'send_email', params: { subject: 'Welcome {{entity.name}}', html: '<p>Thanks for reaching out, {{lead.name}}.</p>' } },
            { type: 'notify', params: { title: `New lead {{entity.name}} ${RUN}` } },
          ],
        })
        .expect(201);
      automationId = res.body.id;
      created.automations.push(automationId);
      expect(res.body).toMatchObject({ name: marker, trigger: 'lead_created', isActive: true, runCount: 0 });
      expect(res.body.actions).toHaveLength(4);

      const list = await http().get(`${API}/automations`).query({ q: marker, trigger: 'lead_created' }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((a: { id: string }) => a.id)).toEqual([automationId]);
      const patched = await http().patch(`${API}/automations/${automationId}`).set(auth(adminToken)).send({ description: 'updated' }).expect(200);
      expect(patched.body.description).toBe('updated');
      expect((await prisma.auditLog.findMany({ where: { entityId: automationId } })).map((a) => a.action)).toEqual(expect.arrayContaining(['create', 'update']));
    });

    it('runs on lead.created: round-robin owner, task, email and notification; skips non-matching leads', async () => {
      const owners: string[] = [];
      const leadIds: string[] = [];
      for (let i = 0; i < 4; i++) {
        const lead = await createLead({ name: `RR Lead ${i}` });
        leadIds.push(lead.id);
        // wait for this run to finish so the rotation cursor is committed before the next lead
        await eventually(async () => (await runsOf(automationId)).find((r) => r.entityId === lead.id && ['succeeded', 'failed'].includes(r.status)), `automation run for lead ${i}`);
        const row = await prisma.lead.findFirstOrThrow({ where: { id: lead.id } });
        owners.push(row.ownerId as string);
      }
      expect(new Set(owners)).toEqual(new Set(managerIds));
      expect(owners[0]).not.toBe(owners[1]);
      expect(owners[0]).toBe(owners[2]);
      expect(owners[1]).toBe(owners[3]);

      const runs = (await runsOf(automationId)).filter((r) => leadIds.includes(r.entityId));
      expect(runs.every((r) => r.status === 'succeeded')).toBe(true);
      const result = runs[0]?.result as { actions: { type: string; ok: boolean }[] };
      expect(result.actions.map((a) => a.type)).toEqual(['assign_owner', 'create_task', 'send_email', 'notify']);
      expect(result.actions.every((a) => a.ok)).toBe(true);

      const lead0 = leadIds[0] as string;
      const tasks = await prisma.task.findMany({ where: { title: `Call RR Lead 0 ${RUN}` } });
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ priority: 'high', assigneeId: owners[0] });
      const email = await prisma.message.findFirst({ where: { conversation: { leadId: lead0 }, channel: 'email', direction: 'outbound' } });
      expect(email).toMatchObject({ subject: 'Welcome RR Lead 0', status: 'sent' });
      expect(email?.bodyHtml).toContain('Thanks for reaching out, RR Lead 0');
      expect(await prisma.notification.count({ where: { userId: owners[0], title: `New lead RR Lead 0 ${RUN}` } })).toBe(1);

      const detail = await http().get(`${API}/automations/${automationId}`).set(auth(adminToken)).expect(200);
      expect(detail.body.runCount).toBe(4);
      expect(detail.body.lastRunAt).toBeTruthy();

      // does not match: company name lacks the marker -> recorded as skipped, no side effects
      const other = await createLead({ companyName: 'Unrelated Pvt Ltd', name: 'Skipped Lead' });
      const skipped = await eventually(async () => (await runsOf(automationId, 'skipped')).find((r) => r.entityId === other.id), 'skipped run');
      expect(skipped.result).toMatchObject({ reason: 'conditions_not_met' });
      expect((await prisma.lead.findFirstOrThrow({ where: { id: other.id } })).ownerId).toBeNull();
    });

    it('records failures with the error and notifies the creator; inactive automations do not run', async () => {
      const failing = await http()
        .post(`${API}/automations`)
        .set(auth(adminToken))
        .send({
          name: `Failing ${RUN}`,
          trigger: 'lead_created',
          conditions: { all: [{ field: 'name', op: 'eq', value: `Fail Lead ${RUN}` }] },
          actions: [{ type: 'create_task', params: { title: `Never created ${RUN}`, assignee: '00000000-0000-4000-8000-000000000000' } }, { type: 'notify', params: { title: 'unreachable' } }],
        })
        .expect(201);
      created.automations.push(failing.body.id);
      const lead = await createLead({ name: `Fail Lead ${RUN}` });
      const run = await eventually(async () => (await runsOf(failing.body.id, 'failed')).find((r) => r.entityId === lead.id), 'failed run');
      expect(run.error).toMatch(/create_task: .*assignee/i);
      expect((run.result as { actions: unknown[] }).actions).toHaveLength(1); // stops at the first failure
      expect(await prisma.task.count({ where: { title: `Never created ${RUN}` } })).toBe(0);
      await eventually(async () => (await prisma.notification.count({ where: { entityId: failing.body.id, type: 'automation_failed' } })) > 0, 'failure notification');

      await http().patch(`${API}/automations/${failing.body.id}`).set(auth(adminToken)).send({ isActive: false }).expect(200);
      const lead2 = await createLead({ name: `Fail Lead ${RUN}` });
      await sleep(500);
      expect((await runsOf(failing.body.id)).filter((r) => r.entityId === lead2.id)).toHaveLength(0);
    });

    afterAll(async () => {
      // keep the round-robin automation from touching leads created by the later suites
      await prisma.automation.updateMany({ where: { id: { in: created.automations } }, data: { isActive: false } });
    });

    it('soft-deletes', async () => {
      const extra = await http().post(`${API}/automations`).set(auth(adminToken)).send({ name: `Temp ${RUN}`, trigger: 'task_overdue', actions: [{ type: 'notify', params: { title: 't' } }] }).expect(201);
      created.automations.push(extra.body.id);
      await http().delete(`${API}/automations/${extra.body.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/automations/${extra.body.id}`).set(auth(adminToken)).expect(404);
    });
  });

  // ---------------------------------------------------------------------------
  describe('whatsapp webhook', () => {
    const url = `${API}/webhooks/whatsapp`;
    const phoneNumberId = () => process.env.WHATSAPP_PHONE_NUMBER_ID as string;

    it('GET handshake echoes the challenge only for the right verify token (public, no auth)', async () => {
      const ok = await http().get(url).query({ 'hub.mode': 'subscribe', 'hub.verify_token': VERIFY_TOKEN, 'hub.challenge': '424242' }).expect(200);
      expect(ok.text).toBe('424242');
      await http().get(url).query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': '1' }).expect(403);
      await http().get(url).query({ 'hub.mode': 'subscribe', 'hub.challenge': '1' }).expect(403);
    });

    it('POST rejects missing, malformed and wrong signatures', async () => {
      const payload = { entry: [] };
      await postWebhook(payload, { header: null }).expect(401);
      await postWebhook(payload, { header: 'sha256=deadbeef' }).expect(401);
      await postWebhook(payload, { secret: 'not-the-secret' }).expect(401);
      await postWebhook(payload).expect(200);
    });

    it('applies delivery statuses by provider message id and is idempotent on redelivery', async () => {
      const wamid = `wamid.E2E.${RUN}.status`;
      const conv = await prisma.conversation.create({ data: { organizationId: orgId, channel: 'whatsapp', participantAddress: '+919800000001' } });
      created.conversations.push(conv.id);
      const msg = await prisma.message.create({
        data: { organizationId: orgId, conversationId: conv.id, channel: 'whatsapp', direction: 'outbound', status: 'sent', toAddress: '+919800000001', body: 'hello', providerMessageId: wamid, sentAt: new Date() },
      });
      const statusEvent = (status: string, extra: Record<string, unknown> = {}) => ({
        object: 'whatsapp_business_account',
        entry: [{ id: 'WABA', changes: [{ field: 'messages', value: { metadata: { phone_number_id: phoneNumberId() }, statuses: [{ id: wamid, status, timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: '919800000001', ...extra }] } }] }],
      });
      created.wamids.push(`${wamid}:delivered`, `${wamid}:read`, `${wamid}:failed`);

      const delivered = statusEvent('delivered');
      const first = await postWebhook(delivered).expect(200);
      expect(first.body).toMatchObject({ received: 1, processed: 1, duplicates: 0 });
      let row = await prisma.message.findFirstOrThrow({ where: { id: msg.id } });
      expect(row.status).toBe('delivered');
      expect(row.deliveredAt).toBeTruthy();

      // Redelivery of the exact same event: 200, no-op, still one log row
      const dup = await postWebhook(delivered).expect(200);
      expect(dup.body).toMatchObject({ received: 1, processed: 0, duplicates: 1 });
      const logs = await prisma.webhookLog.findMany({ where: { provider: 'whatsapp_cloud', eventId: `${wamid}:delivered` } });
      expect(logs).toHaveLength(1);
      expect(logs[0]).toMatchObject({ status: 'processed', signatureValid: true, organizationId: orgId, attempts: 1 });
      expect(logs[0]?.processedAt).toBeTruthy();

      await postWebhook(statusEvent('read')).expect(200);
      row = await prisma.message.findFirstOrThrow({ where: { id: msg.id } });
      expect(row).toMatchObject({ status: 'read' });
      expect(row.readAt).toBeTruthy();

      // out-of-order receipts never move the status backwards
      await postWebhook(statusEvent('sent')).expect(200);
      created.wamids.push(`${wamid}:sent`);
      expect((await prisma.message.findFirstOrThrow({ where: { id: msg.id } })).status).toBe('read');

      // an unknown message is acknowledged and logged as ignored
      const unknown = { ...statusEvent('delivered') };
      (unknown.entry[0] as { changes: { value: { statuses: { id: string }[] } }[] }).changes[0]!.value.statuses[0]!.id = `wamid.E2E.${RUN}.unknown`;
      created.wamids.push(`wamid.E2E.${RUN}.unknown:delivered`);
      const ignored = await postWebhook(unknown).expect(200);
      expect(ignored.body).toMatchObject({ ignored: 1, failed: 0 });
    });

    it('records failed deliveries with the provider error', async () => {
      const wamid = `wamid.E2E.${RUN}.failed`;
      const conv = await prisma.conversation.create({ data: { organizationId: orgId, channel: 'whatsapp', participantAddress: '+919800000002' } });
      created.conversations.push(conv.id);
      const msg = await prisma.message.create({ data: { organizationId: orgId, conversationId: conv.id, channel: 'whatsapp', direction: 'outbound', status: 'sent', toAddress: '+919800000002', body: 'hi', providerMessageId: wamid } });
      created.wamids.push(`${wamid}:failed`);
      await postWebhook({
        entry: [{ changes: [{ value: { metadata: { phone_number_id: phoneNumberId() }, statuses: [{ id: wamid, status: 'failed', timestamp: '1760000000', errors: [{ code: 131026, title: 'Undeliverable', message: 'Message undeliverable' }] }] } }] }],
      }).expect(200);
      expect(await prisma.message.findFirstOrThrow({ where: { id: msg.id } })).toMatchObject({ status: 'failed', error: 'Message undeliverable' });
    });

    it('stores inbound messages on a thread linked to the lead, notifies the owner, and dedupes redeliveries', async () => {
      const suffix = String(Math.floor(1_000_000 + Math.random() * 8_999_999));
      const waNumber = `9898${suffix}`; // 91 + 10-digit local number
      const ownerId = (await prisma.user.findFirstOrThrow({ where: { email: 'ananya@logisaar.in' } })).id;
      const lead = await createLead({ name: `Inbound Lead ${RUN}`, whatsappNumber: `+91${waNumber.slice(0, 10)}`, ownerId });
      const wamid = `wamid.E2E.${RUN}.inbound`;
      created.wamids.push(wamid);
      const inbound = {
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: phoneNumberId(), display_phone_number: '911234567890' },
                  contacts: [{ wa_id: `91${waNumber.slice(0, 10)}`, profile: { name: 'Inbound Person' } }],
                  messages: [{ id: wamid, from: `91${waNumber.slice(0, 10)}`, type: 'text', timestamp: String(Math.floor(Date.now() / 1000)), text: { body: 'Interested in SEO, please call' } }],
                },
              },
            ],
          },
        ],
      };
      const res = await postWebhook(inbound).expect(200);
      expect(res.body).toMatchObject({ received: 1, processed: 1 });

      const conv = await prisma.conversation.findFirstOrThrow({ where: { leadId: lead.id, channel: 'whatsapp' }, include: { messages: true } });
      created.conversations.push(conv.id);
      expect(conv).toMatchObject({ unreadCount: 1, assigneeId: ownerId, participantAddress: `+91${waNumber.slice(0, 10)}` });
      expect(conv.messages).toHaveLength(1);
      expect(conv.messages[0]).toMatchObject({ direction: 'inbound', status: 'received', body: 'Interested in SEO, please call', providerMessageId: wamid });
      const notes = await prisma.notification.findMany({ where: { userId: ownerId, entityId: conv.id, type: 'message_received' } });
      expect(notes).toHaveLength(1);

      const again = await postWebhook(inbound).expect(200);
      expect(again.body).toMatchObject({ duplicates: 1, processed: 0 });
      expect(await prisma.message.count({ where: { conversationId: conv.id } })).toBe(1);
      expect(await prisma.webhookLog.count({ where: { eventId: wamid } })).toBe(1);

      // it also shows up through the conversations API
      const api = await http().get(`${API}/conversations`).query({ leadId: lead.id }).set(auth(adminToken)).expect(200);
      expect(api.body.data.map((c: { id: string }) => c.id)).toContain(conv.id);
    });
  });

  // ---------------------------------------------------------------------------
  describe('campaigns', () => {
    let tagId: string;
    let templateId: string;
    let leadIds: string[];
    let campaignId: string;

    beforeAll(async () => {
      tagId = (await http().post(`${API}/tags`).set(auth(adminToken)).send({ name: `Campaign audience ${RUN}` }).expect(201)).body.id;
      created.tags.push(tagId);
      leadIds = [];
      for (let i = 0; i < 3; i++) {
        const lead = await createLead({ name: `Camp Lead ${i}`, source: 'referral' });
        leadIds.push(lead.id);
        await http().post(`${API}/tags/${tagId}/attach`).set(auth(adminToken)).send({ entityType: 'lead', entityId: lead.id }).expect(200);
      }
      // a tagged lead without an email address is skipped for email campaigns
      const noEmail = await http().post(`${API}/leads`).set(auth(adminToken)).send({ name: 'No Email Lead', companyName: `NoEmail ${RUN}`, source: 'referral', phone: '+919800000099' }).expect(201);
      created.leads.push(noEmail.body.id);
      await http().post(`${API}/tags/${tagId}/attach`).set(auth(adminToken)).send({ entityType: 'lead', entityId: noEmail.body.id }).expect(200);
      const tpl = await http().post(`${API}/email-templates`).set(auth(adminToken)).send({ name: `Campaign tpl ${RUN}`, subject: 'Hello {{lead.name}} from {{campaign.name}}', bodyHtml: '<p>Hi {{lead.name}}, we have an offer for you.</p>' }).expect(201);
      templateId = tpl.body.id;
      created.templates.push(templateId);
    });

    const audience = () => ({ entity: 'lead', source: ['referral'], tagIds: [tagId] });

    it('validates input (template ownership, channel match, audience filter, approved WhatsApp templates)', async () => {
      const base = { name: `Bad ${RUN}`, channel: 'email', audienceFilter: audience() };
      await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ ...base, emailTemplateId: '00000000-0000-4000-8000-000000000000' }).expect(400);
      await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ ...base, audienceFilter: { entity: 'lead', status: ['bogus'] } }).expect(400);
      await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ ...base, audienceFilter: { entity: 'client', source: ['website'] } }).expect(400);
      const pending = await prisma.whatsappTemplate.findFirstOrThrow({ where: { approvalStatus: 'pending' } });
      await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ name: `WA ${RUN}`, channel: 'whatsapp', whatsappTemplateId: pending.id, audienceFilter: audience() }).expect(400);
      await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ ...base, whatsappTemplateId: pending.id }).expect(400);
    });

    it('creates a draft, builds recipients from the audience filter, and refuses to send without a template', async () => {
      const draft = await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ name: `Diwali ${RUN}`, channel: 'email', audienceFilter: audience() }).expect(201);
      campaignId = draft.body.id;
      created.campaigns.push(campaignId);
      expect(draft.body).toMatchObject({ status: 'draft', totalRecipients: 0, sentCount: 0 });
      await http().post(`${API}/campaigns/${campaignId}/send`).set(auth(adminToken)).expect(400); // no emailTemplateId yet

      await http().patch(`${API}/campaigns/${campaignId}`).set(auth(adminToken)).send({ emailTemplateId: templateId }).expect(200);
      const built = await http().post(`${API}/campaigns/${campaignId}/recipients/build`).set(auth(adminToken)).expect(200);
      expect(built.body).toEqual({ total: 3, added: 3, removed: 0 }); // 3 tagged referral leads with emails
      const rebuilt = await http().post(`${API}/campaigns/${campaignId}/recipients/build`).set(auth(adminToken)).expect(200);
      expect(rebuilt.body).toEqual({ total: 3, added: 0, removed: 0 });

      const recipients = await http().get(`${API}/campaigns/${campaignId}/recipients`).query({ sort: 'address' }).set(auth(adminToken)).expect(200);
      expect(recipients.body.meta.total).toBe(3);
      expect(recipients.body.data[0]).toMatchObject({ status: 'pending', leadId: expect.any(String) });
      expect((await http().get(`${API}/campaigns/${campaignId}`).set(auth(adminToken)).expect(200)).body.totalRecipients).toBe(3);
    });

    it('rejects scheduling in the past and schedules in the future', async () => {
      await http().post(`${API}/campaigns/${campaignId}/schedule`).set(auth(adminToken)).send({ scheduledAt: new Date(Date.now() - 3600_000).toISOString() }).expect(400);
      const at = new Date(Date.now() + 3600_000).toISOString();
      const scheduled = await http().post(`${API}/campaigns/${campaignId}/schedule`).set(auth(adminToken)).send({ scheduledAt: at }).expect(200);
      expect(scheduled.body).toMatchObject({ status: 'scheduled', scheduledAt: at });
    });

    it('starts due scheduled campaigns (scheduler) and delivers one message per recipient with live counters', async () => {
      const started = await app.get(CampaignsService).runDueCampaigns(new Date(Date.now() + 2 * 3600_000));
      expect(started).toBeGreaterThanOrEqual(1);
      const done = await eventually(async () => {
        const c = (await http().get(`${API}/campaigns/${campaignId}`).set(auth(adminToken)).expect(200)).body;
        return c.status === 'sent' && c.sentCount === 3 ? c : null;
      }, 'campaign to complete');
      expect(done).toMatchObject({ status: 'sent', totalRecipients: 3, sentCount: 3, failedCount: 0 });
      expect(done.startedAt).toBeTruthy();
      expect(done.completedAt).toBeTruthy();

      const messages = await prisma.message.findMany({ where: { campaignId } });
      expect(messages).toHaveLength(3);
      expect(messages.every((m) => m.status === 'sent' && m.direction === 'outbound' && m.channel === 'email')).toBe(true);
      expect(messages.map((m) => m.subject).sort()).toEqual([0, 1, 2].map((i) => `Hello Camp Lead ${i} from Diwali ${RUN}`));
      const recipients = await http().get(`${API}/campaigns/${campaignId}/recipients`).set(auth(adminToken)).expect(200);
      expect(recipients.body.data.every((r: { status: string; messageId: string }) => r.status === 'sent' && r.messageId)).toBe(true);
      // A finished campaign cannot be restarted or edited
      await http().post(`${API}/campaigns/${campaignId}/send`).set(auth(adminToken)).expect(409);
      await http().patch(`${API}/campaigns/${campaignId}`).set(auth(adminToken)).send({ name: 'x' }).expect(409);
    });

    it('mirrors delivery receipts into recipients and counters (WhatsApp-style status updates)', async () => {
      const message = await prisma.message.findFirstOrThrow({ where: { campaignId }, orderBy: { createdAt: 'asc' } });
      await prisma.message.update({ where: { id: message.id }, data: { providerMessageId: `wamid.E2E.${RUN}.camp` } });
      const wamid = `wamid.E2E.${RUN}.camp`;
      created.wamids.push(`${wamid}:delivered`, `${wamid}:read`);
      const event = (status: string) => ({ entry: [{ changes: [{ value: { metadata: { phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID }, statuses: [{ id: wamid, status, timestamp: String(Math.floor(Date.now() / 1000)) }] } }] }] });
      await postWebhook(event('delivered')).expect(200);
      await postWebhook(event('read')).expect(200);
      const c = await eventually(async () => {
        const body = (await http().get(`${API}/campaigns/${campaignId}`).set(auth(adminToken)).expect(200)).body;
        return body.readCount === 1 ? body : null;
      }, 'read counter');
      expect(c).toMatchObject({ sentCount: 3, deliveredCount: 1, readCount: 1, failedCount: 0 });
    });

    it('send-now, pause/cancel and delete lifecycle', async () => {
      const second = await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ name: `Now ${RUN}`, channel: 'email', emailTemplateId: templateId, audienceFilter: audience() }).expect(201);
      created.campaigns.push(second.body.id);
      await http().post(`${API}/campaigns/${second.body.id}/pause`).set(auth(adminToken)).expect(409); // not sending
      const sent = await http().post(`${API}/campaigns/${second.body.id}/send`).set(auth(adminToken)).expect(200); // builds the audience on demand
      expect(sent.body.totalRecipients).toBe(3);
      await eventually(async () => (await http().get(`${API}/campaigns/${second.body.id}`).set(auth(adminToken)).expect(200)).body.status === 'sent', 'send-now to complete');

      const third = await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ name: `Cancel ${RUN}`, channel: 'email', emailTemplateId: templateId, audienceFilter: audience() }).expect(201);
      created.campaigns.push(third.body.id);
      const cancelled = await http().post(`${API}/campaigns/${third.body.id}/cancel`).set(auth(adminToken)).expect(200);
      expect(cancelled.body.status).toBe('cancelled');
      await http().post(`${API}/campaigns/${third.body.id}/send`).set(auth(adminToken)).expect(409);
      await http().delete(`${API}/campaigns/${third.body.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/campaigns/${third.body.id}`).set(auth(adminToken)).expect(404);
      const list = await http().get(`${API}/campaigns`).query({ q: RUN, status: 'sent', sort: 'name' }).set(auth(adminToken)).expect(200);
      expect(list.body.data).toHaveLength(2);
    });

    it('WhatsApp campaigns: per-recipient queueing errors are recorded, delivery failures reach the counters', async () => {
      // 1) approved template whose variables the lead cannot satisfy (owner.name) -> recipient failed, nothing queued
      const welcome = await prisma.whatsappTemplate.findFirstOrThrow({ where: { name: 'lead_welcome', approvalStatus: 'approved' } });
      const bad = await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ name: `WA bad ${RUN}`, channel: 'whatsapp', whatsappTemplateId: welcome.id, audienceFilter: { entity: 'lead', tagIds: [tagId] } }).expect(201);
      created.campaigns.push(bad.body.id);
      expect((await http().post(`${API}/campaigns/${bad.body.id}/recipients/build`).set(auth(adminToken)).expect(200)).body.total).toBe(1); // only the tagged lead with a phone
      await http().post(`${API}/campaigns/${bad.body.id}/send`).set(auth(adminToken)).expect(200);
      const badDone = await eventually(async () => {
        const c = (await http().get(`${API}/campaigns/${bad.body.id}`).set(auth(adminToken)).expect(200)).body;
        return c.status === 'sent' ? c : null;
      }, 'whatsapp campaign with unresolvable variables to finish');
      expect(badDone).toMatchObject({ totalRecipients: 1, failedCount: 1, sentCount: 0 });
      const badRecipient = (await http().get(`${API}/campaigns/${bad.body.id}/recipients`).set(auth(adminToken)).expect(200)).body.data[0];
      expect(badRecipient).toMatchObject({ status: 'failed' });
      expect(badRecipient.error).toMatch(/Missing values/);

      // 2) satisfiable approved template: one whatsapp message is queued; with no WhatsApp credentials it fails to deliver
      const tpl = await prisma.whatsappTemplate.create({
        data: { organizationId: orgId, name: `e2e_${RUN}`, language: 'en', category: 'marketing', bodyText: 'Hello {{1}}, festive offer!', variables: ['lead.name'], approvalStatus: 'approved' },
      });
      created.waTemplates.push(tpl.id);
      const wa = await http().post(`${API}/campaigns`).set(auth(adminToken)).send({ name: `WA ${RUN}`, channel: 'whatsapp', whatsappTemplateId: tpl.id, audienceFilter: { entity: 'lead', tagIds: [tagId] } }).expect(201);
      created.campaigns.push(wa.body.id);
      await http().post(`${API}/campaigns/${wa.body.id}/send`).set(auth(adminToken)).expect(200);
      const done = await eventually(async () => {
        const c = (await http().get(`${API}/campaigns/${wa.body.id}`).set(auth(adminToken)).expect(200)).body;
        return c.status === 'sent' && c.failedCount === 1 ? c : null;
      }, 'whatsapp campaign delivery failure to reach the counters');
      expect(done).toMatchObject({ totalRecipients: 1, failedCount: 1, sentCount: 0 });
      const msg = await prisma.message.findFirstOrThrow({ where: { campaignId: wa.body.id, channel: 'whatsapp' } });
      expect(msg).toMatchObject({ status: 'failed', body: 'Hello No Email Lead, festive offer!' });
      expect(msg.error).toMatch(/not configured/);
    });
  });

  // ---------------------------------------------------------------------------
  describe('scheduled messages', () => {
    let leadId: string;
    beforeAll(async () => {
      const lead = await createLead({ name: `Sched Lead ${RUN}`, whatsappNumber: '+919811122233' });
      leadId = lead.id;
      // Open the 24h WhatsApp session window for this lead (an inbound message), since the
      // free-text whatsapp message scheduled below is not a template send.
      await postWebhook({
        entry: [
          {
            changes: [
              {
                value: {
                  metadata: { phone_number_id: process.env.WHATSAPP_PHONE_NUMBER_ID },
                  contacts: [{ wa_id: '919811122233', profile: { name: 'Sched Lead' } }],
                  messages: [{ id: `wamid.E2E.${RUN}.sched-open`, from: '919811122233', type: 'text', timestamp: String(Math.floor(Date.now() / 1000)), text: { body: 'Hi' } }],
                },
              },
            ],
          },
        ],
      }).expect(200);
    });

    it('validates input', async () => {
      const soon = new Date(Date.now() + 3600_000).toISOString();
      await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'email', leadId, subject: 's', body: 'b', scheduledFor: new Date(Date.now() - 3600_000).toISOString() }).expect(400);
      await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'email', leadId, scheduledFor: soon }).expect(400); // no subject/body/template
      await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'whatsapp', leadId, body: 'x', whatsappTemplateId: '00000000-0000-4000-8000-000000000000', scheduledFor: soon }).expect(400);
      await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'email', leadId: '00000000-0000-4000-8000-000000000000', toAddress: 'a@b.co', subject: 's', body: 'b', scheduledFor: soon }).expect(400);
      await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'email', subject: 's', body: 'b', scheduledFor: soon }).expect(400); // nothing to resolve an address from
    });

    it('creates, edits, lists and cancels pending messages', async () => {
      const when = new Date(Date.now() + 3 * 3600_000).toISOString();
      const res = await http().post(`${API}/scheduled-messages`).set(auth(memberToken)).send({ channel: 'email', leadId, subject: 'Follow up', body: 'Hi {{lead.name}}\n\nJust checking in.', scheduledFor: when }).expect(201);
      created.scheduled.push(res.body.id);
      expect(res.body).toMatchObject({ status: 'pending', channel: 'email', leadId, scheduledFor: when, attempts: 0 });
      expect(res.body.toAddress).toMatch(/@example\.com$/); // defaulted from the lead

      const edited = await http().patch(`${API}/scheduled-messages/${res.body.id}`).set(auth(memberToken)).send({ subject: 'Follow up v2' }).expect(200);
      expect(edited.body.subject).toBe('Follow up v2');
      const list = await http().get(`${API}/scheduled-messages`).query({ leadId, status: 'pending' }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((m: { id: string }) => m.id)).toContain(res.body.id);

      const cancelled = await http().post(`${API}/scheduled-messages/${res.body.id}/cancel`).set(auth(adminToken)).expect(200);
      expect(cancelled.body.status).toBe('cancelled');
      await http().patch(`${API}/scheduled-messages/${res.body.id}`).set(auth(adminToken)).send({ subject: 'x' }).expect(409);
      await http().post(`${API}/scheduled-messages/${res.body.id}/cancel`).set(auth(adminToken)).expect(409);
    });

    it('the processor sends only due messages, exactly once', async () => {
      const svc = app.get(ScheduledMessagesService);
      const future = await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'email', leadId, subject: 'Later', body: 'Not yet', scheduledFor: new Date(Date.now() + 6 * 3600_000).toISOString() }).expect(201);
      const due = await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'email', leadId, subject: 'Due now', body: 'Line one\n\nLine two', scheduledFor: new Date().toISOString() }).expect(201);
      const wa = await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'whatsapp', leadId, body: 'WhatsApp nudge', scheduledFor: new Date().toISOString() }).expect(201);
      created.scheduled.push(future.body.id, due.body.id, wa.body.id);

      const now = new Date(Date.now() + 5_000);
      expect(await svc.processDue(now)).toBeGreaterThanOrEqual(2);
      expect(await svc.processDue(now)).toBe(0); // already claimed / sent

      const sentEmail = (await http().get(`${API}/scheduled-messages/${due.body.id}`).set(auth(adminToken)).expect(200)).body;
      expect(sentEmail).toMatchObject({ status: 'sent', attempts: 1, error: null });
      expect(sentEmail.messageId).toBeTruthy();
      expect(sentEmail.sentAt).toBeTruthy();
      const message = await prisma.message.findFirstOrThrow({ where: { id: sentEmail.messageId } });
      expect(message).toMatchObject({ subject: 'Due now', channel: 'email', status: 'sent', conversationId: sentEmail.conversationId });
      expect(message.bodyHtml).toBe('<p>Line one</p><p>Line two</p>');

      const sentWa = (await http().get(`${API}/scheduled-messages/${wa.body.id}`).set(auth(adminToken)).expect(200)).body;
      expect(sentWa.status).toBe('sent');
      expect(await prisma.message.findFirstOrThrow({ where: { id: sentWa.messageId } })).toMatchObject({ channel: 'whatsapp', body: 'WhatsApp nudge', toAddress: '+919811122233' });

      const stillPending = (await http().get(`${API}/scheduled-messages/${future.body.id}`).set(auth(adminToken)).expect(200)).body;
      expect(stillPending.status).toBe('pending');
      expect(await prisma.message.count({ where: { subject: 'Later' } })).toBe(0);
    });

    it('permanent failures are recorded instead of retried forever', async () => {
      const svc = app.get(ScheduledMessagesService);
      const row = await http().post(`${API}/scheduled-messages`).set(auth(adminToken)).send({ channel: 'whatsapp', toAddress: '+919800000077', body: 'x', scheduledFor: new Date().toISOString() }).expect(201);
      created.scheduled.push(row.body.id);
      // invalid number: queueWhatsapp rejects it (400) -> permanent failure
      await prisma.scheduledMessage.update({ where: { id: row.body.id }, data: { toAddress: '12' } });
      await svc.processDue(new Date(Date.now() + 5_000));
      const failed = (await http().get(`${API}/scheduled-messages/${row.body.id}`).set(auth(adminToken)).expect(200)).body;
      expect(failed).toMatchObject({ status: 'failed', attempts: 1 });
      expect(failed.error).toMatch(/valid phone number/);
    });
  });
});
