import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);

/**
 * Portal branding, SEO reports, and the automations builder catalogue (real Postgres, no Redis).
 * Run against the separate `logisaar_crm_f` database, e.g.:
 *   DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm_f?schema=public pnpm --filter api prisma:deploy
 *   DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm_f?schema=public pnpm --filter api exec tsx prisma/seed.ts
 *   DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm_f?schema=public pnpm --filter api test:e2e -- portal-automations-ui
 */
describe('Portal branding, SEO reports & automations builder (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let orgId: string;
  let orgSlug: string;

  const ids = { clients: [] as string[], users: [] as string[], seoReports: [] as string[], automations: [] as string[] };
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).send({ email, password }).expect(200);
    return res.body as { accessToken: string };
  }

  let clientX: string;
  let clientY: string;
  let portalX: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    adminToken = (await login('admin@logisaar.in', 'Admin@123')).accessToken;

    const org = await prisma.organization.findFirstOrThrow({ where: { slug: 'logisaar' } });
    orgId = org.id;
    orgSlug = org.slug;
    const O = { organizationId: orgId };

    const mkClient = async (name: string, email: string) =>
      (await prisma.client.create({ data: { ...O, name: `${name} ${RUN}`, email, portalEnabled: true } })).id;
    clientX = await mkClient('E2E Reports Client X', `x-${RUN}@e2e.test`);
    clientY = await mkClient('E2E Reports Client Y', `y-${RUN}@e2e.test`);
    ids.clients.push(clientX, clientY);

    const clientRole = await prisma.role.findFirstOrThrow({ where: { ...O, name: 'client' } });
    const hash = await bcrypt.hash('Portal@123', 10);
    const px = await prisma.user.create({ data: { ...O, roleId: clientRole.id, clientId: clientX, email: `px-${RUN}@e2e.test`, name: 'Portal X', passwordHash: hash, isPortalUser: true } });
    ids.users.push(px.id);
    portalX = (await login(`px-${RUN}@e2e.test`, 'Portal@123')).accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.seoReport.deleteMany({ where: { id: { in: ids.seoReports } } });
      await prisma.automation.deleteMany({ where: { id: { in: ids.automations } } });
      await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
      await prisma.client.deleteMany({ where: { id: { in: ids.clients } } });
      await prisma.organization.update({ where: { id: orgId }, data: { primaryColor: '#4F46E5', invoiceFooterText: null, portalWelcomeMessage: null } });
    }
    await app?.close();
  });

  // ----- Settings branding ---------------------------------------------------

  describe('Settings > Branding', () => {
    it('GET/PATCH /settings/organization round-trips branding fields', async () => {
      const before = await http().get(`${API}/settings/organization`).set(auth(adminToken)).expect(200);
      expect(before.body.primaryColor).toMatch(/^#[0-9A-Fa-f]{6}$/);

      const patched = await http()
        .patch(`${API}/settings/organization`)
        .set(auth(adminToken))
        .send({ primaryColor: '#0EA5E9', invoiceFooterText: `GSTIN above. Thank you! ${RUN}`, portalWelcomeMessage: `Welcome to your portal, ${RUN}!` })
        .expect(200);
      expect(patched.body.primaryColor).toBe('#0EA5E9');
      expect(patched.body.invoiceFooterText).toContain(RUN);
      expect(patched.body.portalWelcomeMessage).toContain(RUN);
    });

    it('rejects a non-hex primaryColor', async () => {
      await http().patch(`${API}/settings/organization`).set(auth(adminToken)).send({ primaryColor: 'blue' }).expect(400);
    });
  });

  // ----- Portal branding (public) + /portal/me --------------------------------

  describe('Portal branding', () => {
    it('GET /portal/branding is public (no Authorization) and returns the subset set above', async () => {
      const res = await http().get(`${API}/portal/branding`).query({ organizationSlug: orgSlug }).expect(200);
      expect(res.body).toEqual({ organizationName: expect.any(String), logoUrl: null, primaryColor: '#0EA5E9', portalWelcomeMessage: expect.stringContaining(RUN) });
    });

    it('404s for an unknown organizationSlug and for a missing one', async () => {
      await http().get(`${API}/portal/branding`).query({ organizationSlug: `nope-${RUN}` }).expect(404);
      await http().get(`${API}/portal/branding`).expect(404);
    });

    it('GET /portal/me carries the same branding for the logged-in theme switch', async () => {
      const res = await http().get(`${API}/portal/me`).set(auth(portalX)).expect(200);
      expect(res.body.organization.primaryColor).toBe('#0EA5E9');
      expect(res.body.organization.portalWelcomeMessage).toContain(RUN);
    });
  });

  // ----- SEO reports: staff CRUD + portal scoping -----------------------------

  describe('SEO reports', () => {
    it('staff creates a draft, it is invisible on the portal until published', async () => {
      const created = await http()
        .post(`${API}/seo-reports`)
        .set(auth(adminToken))
        .send({ clientId: clientX, period: '2026-09', metrics: { leadsGenerated: 3, workSummary: `Draft ${RUN}` } })
        .expect(201);
      ids.seoReports.push(created.body.id);
      expect(created.body.publishedAt).toBeNull();

      const portalList = await http().get(`${API}/portal/seo-reports`).set(auth(portalX)).expect(200);
      expect(portalList.body.data.find((r: { id: string }) => r.id === created.body.id)).toBeUndefined();

      const published = await http().post(`${API}/seo-reports/${created.body.id}/publish`).set(auth(adminToken)).expect(200);
      expect(published.body.publishedAt).not.toBeNull();

      const portalListAfter = await http().get(`${API}/portal/seo-reports`).set(auth(portalX)).expect(200);
      const seen = portalListAfter.body.data.find((r: { id: string }) => r.id === created.body.id);
      expect(seen).toBeDefined();
      expect(seen.metrics.workSummary).toContain(RUN);
    });

    it('a client never sees another client\'s SEO reports, published or not', async () => {
      const other = await http().post(`${API}/seo-reports`).set(auth(adminToken)).send({ clientId: clientY, period: '2026-09' }).expect(201);
      ids.seoReports.push(other.body.id);
      await http().post(`${API}/seo-reports/${other.body.id}/publish`).set(auth(adminToken)).expect(200);

      const portalList = await http().get(`${API}/portal/seo-reports`).set(auth(portalX)).expect(200);
      expect(portalList.body.data.find((r: { id: string }) => r.id === other.body.id)).toBeUndefined();
    });

    it('rejects an unknown clientId', async () => {
      await http().post(`${API}/seo-reports`).set(auth(adminToken)).send({ clientId: '00000000-0000-4000-8000-000000000000', period: '2026-09' }).expect(400);
    });
  });

  // ----- Automations builder catalogue ----------------------------------------

  describe('Automations builder catalogue', () => {
    it('GET /automations/triggers lists every AutomationTrigger with a usable field schema', async () => {
      const res = await http().get(`${API}/automations/triggers`).set(auth(adminToken)).expect(200);
      const byTrigger = new Map(res.body.map((e: { trigger: string }) => [e.trigger, e]));
      expect(byTrigger.has('lead_created')).toBe(true);
      const leadCreated = byTrigger.get('lead_created') as { fields: { field: string }[] };
      expect(leadCreated.fields.map((f) => f.field)).toEqual(expect.arrayContaining(['source', 'serviceInterest', 'budgetInr']));
    });

    it('GET /automations/action-types lists exactly the engine\'s action types with their param shape', async () => {
      const res = await http().get(`${API}/automations/action-types`).set(auth(adminToken)).expect(200);
      expect(res.body.map((a: { type: string }) => a.type).sort()).toEqual(['assign_owner', 'create_task', 'notify', 'send_email', 'send_whatsapp']);
      const createTask = res.body.find((a: { type: string }) => a.type === 'create_task');
      expect(createTask.params.find((p: { name: string }) => p.name === 'title').required).toBe(true);
    });

    it('an automation built from exactly the catalogued trigger + action type saves and round-trips', async () => {
      const created = await http()
        .post(`${API}/automations`)
        .set(auth(adminToken))
        .send({
          name: `E2E welcome automation ${RUN}`,
          trigger: 'lead_created',
          conditions: { all: [{ field: 'source', op: 'eq', value: 'website' }] },
          actions: [{ type: 'notify', params: { title: `New website lead (${RUN})` } }],
        })
        .expect(201);
      ids.automations.push(created.body.id);
      expect(created.body.isActive).toBe(true);

      const fetched = await http().get(`${API}/automations/${created.body.id}`).set(auth(adminToken)).expect(200);
      expect(fetched.body.actions[0].params.title).toContain(RUN);
    });
  });
});
