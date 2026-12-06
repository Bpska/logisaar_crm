import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PORTAL_PERMISSIONS } from '@logisaar/shared-types';
import type { AddressInfo } from 'node:net';
import bcrypt from 'bcryptjs';
import { io as ioClient } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);

describe('Logisaar CRM API (e2e, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl: string;
  let adminToken: string;
  const created = { leads: [] as string[], clients: [] as string[], companies: [] as string[], orgs: [] as string[] };

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string, organizationSlug?: string) {
    const res = await http()
      .post(`${API}/auth/login`)
      .send({ email, password, ...(organizationSlug ? { organizationSlug } : {}) })
      .expect(200);
    return res.body as { accessToken: string; refreshToken: string; user: { id: string; permissions: string[] } };
  }
  async function createLead(body: Record<string, unknown> = {}) {
    const res = await http()
      .post(`${API}/leads`)
      .set(auth(adminToken))
      .send({ name: `E2E Lead ${RUN}`, companyName: `E2E Co ${RUN}-${created.leads.length}`, source: 'website', ...body })
      .expect(201);
    created.leads.push(res.body.id);
    return res.body as { id: string; [k: string]: unknown };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    prisma = app.get(PrismaService);
    adminToken = (await login('admin@logisaar.in', 'Admin@123')).accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      const ids = [...created.leads, ...created.clients];
      await prisma.deal.deleteMany({ where: { OR: [{ leadId: { in: created.leads } }, { clientId: { in: created.clients } }] } });
      await prisma.contact.deleteMany({ where: { OR: [{ leadId: { in: created.leads } }, { clientId: { in: created.clients } }] } });
      await prisma.lead.deleteMany({ where: { id: { in: created.leads } } });
      await prisma.client.deleteMany({ where: { id: { in: created.clients } } });
      await prisma.company.deleteMany({ where: { id: { in: created.companies } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: ids } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: ids } } });
      await prisma.notification.deleteMany({ where: { entityId: { in: ids } } });
      await prisma.organization.deleteMany({ where: { id: { in: created.orgs } } });
    }
    await app?.close();
  });

  // ---------------------------------------------------------------------------
  it('GET /health is public and pings the database', async () => {
    const res = await http().get(`${API}/health`).expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('rejects unauthenticated requests and bad credentials in the SPEC error format', async () => {
    const res = await http().get(`${API}/leads`).set('x-request-id', `e2e-${RUN}`).expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, error: 'Unauthorized', path: `${API}/leads`, requestId: `e2e-${RUN}` });
    expect(res.body.timestamp).toBeDefined();
    await http().post(`${API}/auth/login`).send({ email: 'admin@logisaar.in', password: 'wrong' }).expect(401);
  });

  it('login + GET /auth/me returns the AuthUser with resolved permissions', async () => {
    const res = await http().get(`${API}/auth/me`).set(auth(adminToken)).expect(200);
    expect(res.body).toMatchObject({ email: 'admin@logisaar.in', role: 'owner', firstName: 'Chinmay', isPortalUser: false });
    expect(res.body.permissions).toEqual(expect.arrayContaining(['leads:read', 'leads:delete', 'roles:manage']));
  });

  it('lists leads with q search, sort and pagination meta', async () => {
    const search = await http().get(`${API}/leads`).query({ q: 'sahoo' }).set(auth(adminToken)).expect(200);
    expect(search.body.data.map((l: { name: string }) => l.name)).toContain('Dr. Amitabh Sahoo');
    expect(search.body.meta).toMatchObject({ page: 1, pageSize: 20 });

    const sorted = await http().get(`${API}/leads`).query({ sort: '-score,name', pageSize: 5 }).set(auth(adminToken)).expect(200);
    const scores = sorted.body.data.map((l: { score: number }) => l.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(sorted.body.data).toHaveLength(5);
    expect(sorted.body.meta.total).toBeGreaterThanOrEqual(15);

    const filtered = await http()
      .get(`${API}/leads`)
      .query({ status: 'new,contacted', scoreMin: 50 })
      .set(auth(adminToken))
      .expect(200);
    for (const l of filtered.body.data) {
      expect(['new', 'contacted']).toContain(l.status);
      expect(l.score).toBeGreaterThanOrEqual(50);
    }

    const bad = await http().get(`${API}/leads`).query({ sort: 'passwordHash', pageSize: 500 }).set(auth(adminToken)).expect(400);
    expect(bad.body.details).toBeDefined();
  });

  it('creates, reads, updates, changes status, logs activity and soft-deletes a lead (with audit)', async () => {
    const lead = await createLead({ estimatedValue: 125000.5, serviceInterest: ['seo', 'website'], score: 33 });
    expect(lead).toMatchObject({ status: 'new', estimatedValue: '125000.50', serviceInterest: ['seo', 'website'] });

    const upd = await http().patch(`${API}/leads/${lead.id}`).set(auth(adminToken)).send({ score: 61, city: 'Puri' }).expect(200);
    expect(upd.body).toMatchObject({ score: 61, city: 'Puri' });

    await http().patch(`${API}/leads/${lead.id}/status`).set(auth(adminToken)).send({ status: 'lost' }).expect(400);
    const st = await http().patch(`${API}/leads/${lead.id}/status`).set(auth(adminToken)).send({ status: 'qualified' }).expect(200);
    expect(st.body.status).toBe('qualified');

    await http()
      .post(`${API}/leads/${lead.id}/activities`)
      .set(auth(adminToken))
      .send({ type: 'call', description: 'Intro call' })
      .expect(201);
    const acts = await http().get(`${API}/leads/${lead.id}/activities`).set(auth(adminToken)).expect(200);
    expect(acts.body.data.map((a: { type: string }) => a.type)).toEqual(expect.arrayContaining(['call', 'status_change', 'note']));
    const after = await http().get(`${API}/leads/${lead.id}`).set(auth(adminToken)).expect(200);
    expect(after.body.lastContactedAt).not.toBeNull();

    await http().delete(`${API}/leads/${lead.id}`).set(auth(adminToken)).expect(204);
    await http().get(`${API}/leads/${lead.id}`).set(auth(adminToken)).expect(404);
    const row = await prisma.lead.findUnique({ where: { id: lead.id } });
    expect(row?.deletedAt).not.toBeNull();

    const audits = await prisma.auditLog.findMany({ where: { entityId: lead.id }, orderBy: { createdAt: 'asc' } });
    expect(audits.map((a) => a.action)).toEqual(['create', 'update', 'update', 'delete']);
    expect(audits[1]?.after).toMatchObject({ score: 61, city: 'Puri' });
  });

  it('assigns a lead and pushes a realtime notification to the new owner over /ws', async () => {
    const ananya = await login('ananya@logisaar.in', 'Staff@123');
    const socket = ioClient(`${baseUrl}/ws`, { auth: { token: ananya.accessToken }, transports: ['websocket'] });
    await new Promise<void>((resolve, reject) => {
      socket.on('connect', () => resolve());
      socket.on('connect_error', reject);
    });
    const received = new Promise<{ title: string; entityId: string }>((resolve) => socket.on('notification', resolve));

    const lead = await createLead();
    const res = await http().post(`${API}/leads/${lead.id}/assign`).set(auth(adminToken)).send({ ownerId: ananya.user.id }).expect(200);
    expect(res.body.owner).toMatchObject({ id: ananya.user.id, firstName: 'Ananya' });
    const notification = await received;
    expect(notification.entityId).toBe(lead.id);
    socket.disconnect();

    const inbox = await http().get(`${API}/notifications`).query({ unread: true }).set(auth(ananya.accessToken)).expect(200);
    const mine = inbox.body.data.find((n: { entityId: string }) => n.entityId === lead.id);
    expect(mine).toBeDefined();
    await http().patch(`${API}/notifications/${mine.id}/read`).set(auth(ananya.accessToken)).expect(200);
    // Notifications are per-user: the admin cannot mark Ananya's as read.
    await http().patch(`${API}/notifications/${mine.id}/read`).set(auth(adminToken)).expect(404);
  });

  it('converts a lead into company + client + contact + deal in one transaction', async () => {
    const lead = await createLead({ email: `convert-${RUN}@example.in`, estimatedValue: '99000' });
    const res = await http().post(`${API}/leads/${lead.id}/convert`).set(auth(adminToken)).send({ createDeal: true }).expect(200);
    created.clients.push(res.body.client.id);
    created.companies.push(res.body.company.id);
    expect(res.body.lead).toMatchObject({ status: 'won', convertedClientId: res.body.client.id });
    expect(res.body.client).toMatchObject({ status: 'onboarding', company: { id: res.body.company.id } });
    expect(res.body.dealId).toEqual(expect.any(String));

    const deal = await prisma.deal.findUnique({ where: { id: res.body.dealId } });
    expect(deal?.valueInr.toFixed(2)).toBe('99000.00');
    const contact = await prisma.contact.findUnique({ where: { id: res.body.contactId } });
    expect(contact).toMatchObject({ clientId: res.body.client.id, isPrimary: true, email: `convert-${RUN}@example.in` });

    await http().post(`${API}/leads/${lead.id}/convert`).set(auth(adminToken)).send({}).expect(409);

    const overview = await http().get(`${API}/clients/${res.body.client.id}/overview`).set(auth(adminToken)).expect(200);
    expect(overview.body).toMatchObject({ outstandingBalance: '0.00', openTasks: 0, projects: [] });
  });

  it('returns a client overview with aggregates for a seeded client', async () => {
    const list = await http().get(`${API}/clients`).query({ q: 'CarePlus' }).set(auth(adminToken)).expect(200);
    const care = list.body.data[0];
    const res = await http().get(`${API}/clients/${care.id}/overview`).set(auth(adminToken)).expect(200);
    expect(res.body.client.id).toBe(care.id);
    expect(res.body.projects.length).toBeGreaterThan(0);
    expect(typeof res.body.outstandingBalance).toBe('string');
    expect(res.body.onboarding.progressPercent).toBeGreaterThanOrEqual(0);
  });

  it('forbids a member from deleting a lead (403) while allowing reads', async () => {
    const lead = await createLead();
    const member = await login('subham@logisaar.in', 'Staff@123');
    await http().get(`${API}/leads/${lead.id}`).set(auth(member.accessToken)).expect(200);
    const res = await http().delete(`${API}/leads/${lead.id}`).set(auth(member.accessToken)).expect(403);
    expect(res.body).toMatchObject({ statusCode: 403, details: { missing: ['leads:delete'] } });
    await http().get(`${API}/leads/${lead.id}`).set(auth(adminToken)).expect(200);
  });

  it('limits portal users to client-scoped permissions', async () => {
    const portal = await login('portal@client-demo.in', 'Client@123');
    for (const p of portal.user.permissions) expect(PORTAL_PERMISSIONS as readonly string[]).toContain(p);
    await http().get(`${API}/leads`).set(auth(portal.accessToken)).expect(403);
  });

  it('maps unique violations to 409', async () => {
    const roles = await http().get(`${API}/roles`).set(auth(adminToken)).expect(200);
    const member = roles.body.data.find((r: { name: string }) => r.name === 'member');
    const res = await http()
      .post(`${API}/users`)
      .set(auth(adminToken))
      .send({ email: 'admin@logisaar.in', name: 'Dup', password: 'Passw0rd!', roleId: member.id })
      .expect(409);
    expect(res.body.error).toBe('Conflict');
    await http().patch(`${API}/roles/${member.id}`).set(auth(adminToken)).send({ description: 'x' }).expect(403);
  });

  it('isolates tenants: a second organization cannot see or touch Logisaar leads', async () => {
    const seededLead = (await http().get(`${API}/leads`).query({ pageSize: 1 }).set(auth(adminToken)).expect(200)).body.data[0];
    const slug = `e2e-other-${RUN}`;
    const org = await prisma.organization.create({ data: { name: `Other Org ${RUN}`, slug } });
    created.orgs.push(org.id);
    const role = await prisma.role.create({ data: { organizationId: org.id, name: 'admin', isSystem: true } });
    const perms = await prisma.permission.findMany({ where: { resource: { in: ['leads', 'clients'] } } });
    await prisma.rolePermission.createMany({
      data: perms.map((p) => ({ organizationId: org.id, roleId: role.id, permissionId: p.id })),
    });
    // Same email as the Logisaar admin: emails are unique per org, not globally.
    await prisma.user.create({
      data: {
        organizationId: org.id,
        roleId: role.id,
        email: 'admin@logisaar.in',
        name: 'Other Admin',
        passwordHash: await bcrypt.hash('Other@1234', 10),
      },
    });
    const other = await login('admin@logisaar.in', 'Other@1234', slug);
    expect(other.user).toMatchObject({ organizationId: org.id });

    const list = await http().get(`${API}/leads`).set(auth(other.accessToken)).expect(200);
    expect(list.body.meta.total).toBe(0);
    await http().get(`${API}/leads/${seededLead.id}`).set(auth(other.accessToken)).expect(404);
    await http().patch(`${API}/leads/${seededLead.id}`).set(auth(other.accessToken)).send({ score: 1 }).expect(404);
    await http().delete(`${API}/leads/${seededLead.id}`).set(auth(other.accessToken)).expect(404);
    await http().post(`${API}/leads/${seededLead.id}/convert`).set(auth(other.accessToken)).send({}).expect(404);

    const theirs = await http().post(`${API}/leads`).set(auth(other.accessToken)).send({ name: `Secret ${RUN}` }).expect(201);
    const fromLogisaar = await http().get(`${API}/leads`).query({ q: `Secret ${RUN}` }).set(auth(adminToken)).expect(200);
    expect(fromLogisaar.body.meta.total).toBe(0);
    await http().get(`${API}/leads/${theirs.body.id}`).set(auth(adminToken)).expect(404);

    const untouched = await prisma.lead.findUnique({ where: { id: seededLead.id } });
    expect(untouched?.score).toBe(seededLead.score);
    // Original admin login still resolves to Logisaar (oldest active match).
    expect((await login('admin@logisaar.in', 'Admin@123', 'logisaar')).user).not.toMatchObject({ organizationId: org.id });
  });

  it('rotates refresh tokens and revokes the session on reuse', async () => {
    const first = await login('rohit@logisaar.in', 'Staff@123');
    const r1 = await http().post(`${API}/auth/refresh`).send({ refreshToken: first.refreshToken }).expect(200);
    expect(r1.body.refreshToken).not.toBe(first.refreshToken);
    await http().get(`${API}/auth/me`).set(auth(r1.body.accessToken)).expect(200);

    // Re-presenting the rotated-out token = theft: 401 and the whole session is revoked.
    await http().post(`${API}/auth/refresh`).send({ refreshToken: first.refreshToken }).expect(401);
    await http().post(`${API}/auth/refresh`).send({ refreshToken: r1.body.refreshToken }).expect(401);

    // Access tokens are separate from refresh tokens and can't be used to refresh.
    await http().post(`${API}/auth/refresh`).send({ refreshToken: r1.body.accessToken }).expect(401);

    const second = await login('rohit@logisaar.in', 'Staff@123');
    await http().post(`${API}/auth/logout`).set(auth(second.accessToken)).expect(204);
    await http().post(`${API}/auth/refresh`).send({ refreshToken: second.refreshToken }).expect(401);
  });
});
