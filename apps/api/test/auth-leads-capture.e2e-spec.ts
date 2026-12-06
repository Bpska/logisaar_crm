import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { hashToken } from '../src/modules/auth/token-hash';
import { LeadRemindersService } from '../src/modules/leads/lead-reminders.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);
const WEB_SECRET = `e2e-web-${RUN}`;

describe('Auth security + lead capture (e2e, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let orgId: string;
  const created = { leads: [] as string[], users: [] as string[], rules: [] as string[], batches: [] as string[], roles: [] as string[] };

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).set('User-Agent', 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0').send({ email, password }).expect(200);
    return res.body as { accessToken: string; refreshToken: string; requires2fa?: boolean; tempToken?: string; user: { id: string } };
  }

  beforeAll(async () => {
    process.env.WEBSITE_LEADS_WEBHOOK_SECRET = WEB_SECRET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const admin = await login('admin@logisaar.in', 'Admin@123');
    adminToken = admin.accessToken;
    orgId = (await prisma.user.findUniqueOrThrow({ where: { id: admin.user.id } })).organizationId;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.leadAssignmentRule.deleteMany({ where: { id: { in: created.rules } } });
      await prisma.leadImportBatch.deleteMany({ where: { id: { in: created.batches } } });
      await prisma.webhookLog.deleteMany({ where: { eventId: { contains: RUN } } });
      await prisma.notification.deleteMany({ where: { entityId: { in: created.leads } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: created.leads } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: [...created.leads, ...created.users] } } });
      await prisma.lead.deleteMany({ where: { id: { in: created.leads } } });
      await prisma.user.deleteMany({ where: { id: { in: created.users } } });
      await prisma.role.deleteMany({ where: { id: { in: created.roles } } });
      // Rohit is reused: make sure 2FA is off and his sessions from this run are gone.
      await prisma.user.updateMany({ where: { email: 'rohit@logisaar.in' }, data: { twoFactorEnabled: false, twoFactorSecret: null, twoFactorEnabledAt: null } });
      await prisma.userBackupCode.deleteMany({ where: { user: { email: 'rohit@logisaar.in' } } });
    }
    await app?.close();
  });

  it('TOTP 2FA: setup -> enable -> login challenge -> verify (TOTP and one-time backup code) -> disable', async () => {
    const rohit = await login('rohit@logisaar.in', 'Staff@123');
    const setup = await http().post(`${API}/auth/2fa/setup`).set(auth(rohit.accessToken)).expect(200);
    expect(setup.body.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    const secret: string = setup.body.secret;
    await http().post(`${API}/auth/2fa/enable`).set(auth(rohit.accessToken)).send({ code: '000000' }).expect(400);
    const enabled = await http().post(`${API}/auth/2fa/enable`).set(auth(rohit.accessToken)).send({ code: authenticator.generate(secret) }).expect(200);
    expect(enabled.body.backupCodes).toHaveLength(10);

    const challenge = await login('rohit@logisaar.in', 'Staff@123');
    expect(challenge).toMatchObject({ requires2fa: true });
    expect(challenge.accessToken).toBeUndefined();
    // The challenge token is not an access token.
    await http().get(`${API}/auth/me`).set(auth(challenge.tempToken!)).expect(401);
    await http().post(`${API}/auth/2fa/verify`).send({ tempToken: challenge.tempToken, code: '123456' }).expect(401);
    const verified = await http().post(`${API}/auth/2fa/verify`).send({ tempToken: challenge.tempToken, code: authenticator.generate(secret) }).expect(200);
    expect(verified.body.accessToken).toBeDefined();

    const backup = enabled.body.backupCodes[0] as string;
    const c2 = await login('rohit@logisaar.in', 'Staff@123');
    await http().post(`${API}/auth/2fa/verify`).send({ tempToken: c2.tempToken, code: backup }).expect(200);
    const c3 = await login('rohit@logisaar.in', 'Staff@123');
    await http().post(`${API}/auth/2fa/verify`).send({ tempToken: c3.tempToken, code: backup }).expect(401);

    const status = await http().get(`${API}/auth/2fa`).set(auth(verified.body.accessToken)).expect(200);
    expect(status.body).toMatchObject({ enabled: true, backupCodesRemaining: 9 });
    await http().post(`${API}/auth/2fa/disable`).set(auth(verified.body.accessToken)).send({ code: authenticator.generate(secret) }).expect(204);
    expect((await login('rohit@logisaar.in', 'Staff@123')).accessToken).toBeDefined();
  });

  it('sessions: lists devices, revoking one kills its access + refresh token, logout-all', async () => {
    const a = await login('priyanka@logisaar.in', 'Staff@123');
    const b = await login('priyanka@logisaar.in', 'Staff@123');
    const list = await http().get(`${API}/auth/sessions`).set(auth(a.accessToken)).expect(200);
    const current = list.body.find((s: { current: boolean }) => s.current);
    const other = list.body.find((s: { current: boolean; id: string }) => !s.current);
    expect(current.deviceLabel).toBe('Chrome on Linux');
    expect(other).toBeDefined();
    await http().delete(`${API}/auth/sessions/${other.id}`).set(auth(a.accessToken)).expect(204);
    // b was the other session (most recent sessions first, a is current)
    const bMe = await http().get(`${API}/auth/me`).set(auth(b.accessToken));
    const aMe = await http().get(`${API}/auth/me`).set(auth(a.accessToken));
    expect([bMe.status, aMe.status].sort()).toEqual([200, 401]);
    const live = bMe.status === 200 ? b : a;
    await http().post(`${API}/auth/sessions/logout-all`).set(auth(live.accessToken)).expect(200);
    await http().get(`${API}/auth/me`).set(auth(live.accessToken)).expect(401);
    await http().post(`${API}/auth/refresh`).send({ refreshToken: live.refreshToken }).expect(401);
  });

  it('forgot/reset password: generic response, one-time token, sessions revoked', async () => {
    const unknown = await http().post(`${API}/auth/forgot-password`).send({ email: `nobody-${RUN}@x.in` }).expect(200);
    const known = await http().post(`${API}/auth/forgot-password`).send({ email: 'subham@logisaar.in' }).expect(200);
    expect(known.body).toEqual(unknown.body);

    const email = `reset-${RUN}@logisaar.in`;
    const member = await prisma.role.findFirstOrThrow({ where: { organizationId: orgId, name: 'member' } });
    const user = await prisma.user.create({ data: { organizationId: orgId, roleId: member.id, email, name: 'Reset Me', passwordHash: await bcrypt.hash('Old@12345', 4) } });
    created.users.push(user.id);
    const session = await login(email, 'Old@12345');
    const token = `e2e-reset-token-${RUN}-abcdefghijkl`;
    await prisma.passwordResetToken.create({ data: { organizationId: orgId, userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60_000) } });

    await http().post(`${API}/auth/reset-password`).send({ token, newPassword: 'weak' }).expect(400);
    await http().post(`${API}/auth/reset-password`).send({ token, newPassword: 'New@12345' }).expect(200);
    await http().post(`${API}/auth/reset-password`).send({ token, newPassword: 'New@12345' }).expect(400);
    await http().get(`${API}/auth/me`).set(auth(session.accessToken)).expect(401);
    await http().post(`${API}/auth/login`).send({ email, password: 'Old@12345' }).expect(401);
    await login(email, 'New@12345');
  });

  it('permission matrix: read, owner edits system roles, owner role is locked', async () => {
    const roles = (await http().get(`${API}/roles`).set(auth(adminToken)).expect(200)).body.data as { id: string; name: string }[];
    const member = roles.find((r) => r.name === 'member')!;
    const owner = roles.find((r) => r.name === 'owner')!;
    const perms = await http().get(`${API}/roles/${member.id}/permissions`).set(auth(adminToken)).expect(200);
    expect(perms.body).toMatchObject({ roleName: 'member', isSystem: true, editable: true });
    const catalogue = (await http().get(`${API}/permissions`).set(auth(adminToken)).expect(200)).body as { id: string; key: string }[];
    const exportable = catalogue.find((p) => p.key === 'reports:read')!;
    const ids: string[] = perms.body.permissionIds;
    const without = ids.filter((id) => id !== exportable.id);
    const saved = await http().put(`${API}/roles/${member.id}/permissions`).set(auth(adminToken)).send({ permissionIds: without }).expect(200);
    expect(saved.body.permissions).not.toContain('reports:read');
    await http().put(`${API}/roles/${member.id}/permissions`).set(auth(adminToken)).send({ permissionIds: ids }).expect(200);
    await http().put(`${API}/roles/${owner.id}/permissions`).set(auth(adminToken)).send({ permissionIds: [] }).expect(403);
  });

  it('record-level scope: a sales user only sees and touches leads they own', async () => {
    let sales = await prisma.role.findFirst({ where: { organizationId: orgId, name: 'sales', deletedAt: null } });
    if (!sales) {
      const keys = ['leads:read', 'leads:write', 'leads:import'];
      sales = await prisma.role.create({ data: { organizationId: orgId, name: 'sales', isSystem: false } });
      created.roles.push(sales.id);
      const p = await prisma.permission.findMany({ where: { key: { in: keys } } });
      await prisma.rolePermission.createMany({ data: p.map((x) => ({ organizationId: orgId, roleId: sales!.id, permissionId: x.id })) });
    }
    const email = `sales-${RUN}@logisaar.in`;
    const u = await prisma.user.create({ data: { organizationId: orgId, roleId: sales.id, email, name: 'Sales Exec', passwordHash: await bcrypt.hash('Sales@123', 4) } });
    created.users.push(u.id);
    const s = await login(email, 'Sales@123');
    const seeded = (await http().get(`${API}/leads`).query({ pageSize: 1 }).set(auth(adminToken)).expect(200)).body.data[0];

    const mine = await http().post(`${API}/leads`).set(auth(s.accessToken)).send({ name: `Own Lead ${RUN}`, email: `own-${RUN}@x.in` }).expect(201);
    created.leads.push(mine.body.id);
    expect(mine.body.ownerId).toBe(u.id);
    const list = await http().get(`${API}/leads`).set(auth(s.accessToken)).expect(200);
    expect(list.body.data.map((l: { id: string }) => l.id)).toEqual([mine.body.id]);
    await http().get(`${API}/leads/${seeded.id}`).set(auth(s.accessToken)).expect(404);
    await http().patch(`${API}/leads/${seeded.id}`).set(auth(s.accessToken)).send({ score: 1 }).expect(404);
    // Admin still sees everything.
    await http().get(`${API}/leads/${mine.body.id}`).set(auth(adminToken)).expect(200);
  });

  it('CSV import holds duplicates for review and resolves them', async () => {
    const seeded = (await http().get(`${API}/leads`).query({ pageSize: 50 }).set(auth(adminToken)).expect(200)).body.data.find((l: { email: string | null }) => l.email);
    const csv = `Full Name,Email,Phone,Company,Service,Budget\nImport One ${RUN},imp1-${RUN}@x.in,9000011111,Imp Co ${RUN},SEO,1.5 lakh\nDup Person,${seeded.email.toUpperCase()},,,,\nBad Row,not-an-email,,,,\n`;
    const preview = await http().post(`${API}/leads/import/preview`).set(auth(adminToken)).attach('file', Buffer.from(csv), 'leads.csv').expect(200);
    expect(preview.body).toMatchObject({ totalRows: 3, suggestedMapping: { name: 'Full Name', email: 'Email' } });

    const res = await http().post(`${API}/leads/import`).set(auth(adminToken)).field('source', 'event').attach('file', Buffer.from(csv), 'leads.csv').expect(200);
    created.batches.push(res.body.batchId);
    expect(res.body).toMatchObject({ status: 'pending_review', imported: 1, errors: [{ row: 4 }] });
    expect(res.body.duplicates).toHaveLength(1);
    expect(res.body.duplicates[0]).toMatchObject({ matchedLeadId: seeded.id, matchReason: 'email', resolution: 'pending' });
    const importedLead = await prisma.lead.findFirstOrThrow({ where: { email: `imp1-${RUN}@x.in` } });
    created.leads.push(importedLead.id);
    expect(importedLead).toMatchObject({ source: 'event', serviceInterest: ['seo'] });
    expect(importedLead.estimatedValue?.toString()).toBe('150000');
    expect(importedLead.score).toBeGreaterThan(0);

    const resolved = await http().post(`${API}/leads/import/${res.body.batchId}/resolve`).set(auth(adminToken)).send({ decisions: [{ duplicateId: res.body.duplicates[0].id, action: 'skip' }] }).expect(200);
    expect(resolved.body).toMatchObject({ status: 'completed', skipped: 1 });
  });

  it('website webhook is idempotent and round-robin assigns the Sales team', async () => {
    const sales = await prisma.team.findFirstOrThrow({ where: { organizationId: orgId, name: 'Sales' } });
    const rule = await http().post(`${API}/lead-assignment-rules`).set(auth(adminToken)).send({ name: `RR ${RUN}`, strategy: 'round_robin', priority: 0, targetTeamId: sales.id, conditions: { sources: ['website'] } }).expect(201);
    created.rules.push(rule.body.id);
    try {
      const post = (i: number) =>
        http().post(`${API}/webhooks/leads/website`).set('X-Webhook-Secret', WEB_SECRET).send({ submissionId: `${RUN}-${i}`, name: `Web ${RUN} ${i}`, email: `web${i}-${RUN}@x.in`, service_interest: 'website', budget_inr: '₹2 lakh' });
      await http().post(`${API}/webhooks/leads/website`).set('X-Webhook-Secret', 'wrong').send({}).expect(401);
      const r1 = await post(1).expect(200);
      const again = await post(1).expect(200);
      const r2 = await post(2).expect(200);
      expect(again.body).toMatchObject({ created: 0, duplicates: 1 });
      const ids = [...r1.body.leadIds, ...r2.body.leadIds] as string[];
      created.leads.push(...ids);
      expect(ids).toHaveLength(2);
      const leads = await prisma.lead.findMany({ where: { id: { in: ids } }, include: { activities: true } });
      const owners = new Set(leads.map((l) => l.ownerId));
      expect(owners.size).toBe(2); // two Sales members, alternating
      expect(leads.every((l) => l.source === 'website' && l.estimatedValue?.toString() === '200000')).toBe(true);
      expect(leads[0]!.activities.some((a) => a.type === 'form_submission')).toBe(true);
      expect(await prisma.webhookLog.count({ where: { provider: 'website_form', eventId: `web:${RUN}-1` } })).toBe(1);
    } finally {
      await http().delete(`${API}/lead-assignment-rules/${rule.body.id}`).set(auth(adminToken)).expect(204);
    }
  });

  it('follow-up reminders drive the overdue list and the overdue job', async () => {
    const lead = await http().post(`${API}/leads`).set(auth(adminToken)).send({ name: `Overdue ${RUN}`, ownerId: (await prisma.user.findFirstOrThrow({ where: { email: 'ananya@logisaar.in' } })).id }).expect(201);
    created.leads.push(lead.body.id);
    const reminder = await http().post(`${API}/leads/${lead.body.id}/reminders`).set(auth(adminToken)).send({ title: 'Call back', dueAt: new Date(Date.now() - 3_600_000).toISOString() }).expect(201);
    expect(reminder.body.overdue).toBe(true);
    const detail = await http().get(`${API}/leads/${lead.body.id}`).set(auth(adminToken)).expect(200);
    expect(detail.body.isOverdue).toBe(true);
    const overdue = await http().get(`${API}/leads/overdue`).query({ pageSize: 100 }).set(auth(adminToken)).expect(200);
    expect(overdue.body.data.map((l: { id: string }) => l.id)).toContain(lead.body.id);
    const filtered = await http().get(`${API}/leads`).query({ overdue: true, q: `Overdue ${RUN}` }).set(auth(adminToken)).expect(200);
    expect(filtered.body.meta.total).toBe(1);

    expect(await app.get(LeadRemindersService).flagOverdue()).toBeGreaterThanOrEqual(1);
    expect(await prisma.notification.count({ where: { entityId: lead.body.id, type: 'lead_overdue' } })).toBe(1);
    expect(await app.get(LeadRemindersService).flagOverdue()).toBe(0);

    await http().patch(`${API}/leads/${lead.body.id}/reminders/${reminder.body.id}`).set(auth(adminToken)).send({ status: 'done' }).expect(200);
    expect((await http().get(`${API}/leads/${lead.body.id}`).set(auth(adminToken)).expect(200)).body.isOverdue).toBe(false);
    const score = await http().post(`${API}/leads/${lead.body.id}/recalculate-score`).set(auth(adminToken)).expect(200);
    expect(score.body.breakdown).toMatchObject({ score: expect.any(Number), source: 5 });
  });
});
