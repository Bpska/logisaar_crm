import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { EmailProvider, JsonTransportEmailProvider } from '../src/modules/email/email-provider';
import { ReportsModule } from '../src/modules/reports/reports.module';
import { ScheduledReportsScheduler } from '../src/modules/reports/scheduled-reports.scheduler';

const API = '/api/v1';
const RUN = Date.now().toString(36);

/**
 * Custom report builder (run / save / export CSV+PDF) and scheduled email reports (CRUD, scheduler
 * tick, run-now) against real Postgres: permissions, validation and organization scoping.
 */
describe('Custom & scheduled reports (e2e, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mailer: JsonTransportEmailProvider;
  let orgId: string;
  let adminToken: string;
  let memberToken: string;
  let devToken: string;
  let otherToken: string;
  const users: string[] = [];
  let otherOrgId: string | null = null;
  let savedId: string;

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const login = async (email: string, password: string, organizationSlug?: string): Promise<string> =>
    (await http().post(`${API}/auth/login`).send({ email, password, organizationSlug }).expect(200)).body.accessToken;
  const binary = (res: request.Response, cb: (err: Error | null, body: Buffer) => void) => {
    const chunks: Buffer[] = [];
    res.on('data', (c: Buffer) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  };
  const ourLeads = { name: { contains: RUN } };
  const recipient = (n: string) => `e2e-${n}-${RUN}@example.com`;
  const sentTo = (addr: string) => mailer.sent.filter((m) => m.to === addr);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    mailer = app.select(ReportsModule).get(EmailProvider) as JsonTransportEmailProvider;
    expect(mailer).toBeInstanceOf(JsonTransportEmailProvider);

    adminToken = await login('admin@logisaar.in', 'Admin@123', 'logisaar');
    orgId = (await prisma.user.findFirstOrThrow({ where: { email: 'admin@logisaar.in', organization: { slug: 'logisaar' } } })).organizationId;
    const O = { organizationId: orgId };
    const passwordHash = await bcrypt.hash('Report@1234', 10);
    const memberRole = await prisma.role.findFirstOrThrow({ where: { ...O, name: 'member' } });
    const devRole = await prisma.role.findFirstOrThrow({ where: { ...O, name: 'developer' } });
    users.push((await prisma.user.create({ data: { ...O, roleId: memberRole.id, email: `e2e-crm-${RUN}@logisaar.in`, name: `CR Member ${RUN}`, passwordHash } })).id);
    users.push((await prisma.user.create({ data: { ...O, roleId: devRole.id, email: `e2e-crd-${RUN}@logisaar.in`, name: `CR Dev ${RUN}`, passwordHash } })).id);
    memberToken = await login(`e2e-crm-${RUN}@logisaar.in`, 'Report@1234', 'logisaar');
    devToken = await login(`e2e-crd-${RUN}@logisaar.in`, 'Report@1234', 'logisaar');

    await prisma.lead.createMany({
      data: [
        { ...O, name: `E2E CR A ${RUN}`, source: 'event', status: 'new', estimatedValue: 1000 },
        { ...O, name: `E2E CR B ${RUN}`, source: 'event', status: 'new', estimatedValue: 2500.5 },
        { ...O, name: `E2E CR C ${RUN}`, source: 'referral', status: 'won', estimatedValue: 400 },
      ],
    });

    // A second organization with full report + lead access.
    const slug = `e2e-cr-${RUN}`;
    const org = await prisma.organization.create({ data: { name: `CR Other ${RUN}`, slug } });
    otherOrgId = org.id;
    const role = await prisma.role.create({ data: { organizationId: org.id, name: 'admin', isSystem: true } });
    const perms = await prisma.permission.findMany({ where: { key: { in: ['reports:read', 'reports:write', 'reports:delete', 'leads:read'] } } });
    await prisma.rolePermission.createMany({ data: perms.map((p) => ({ organizationId: org.id, roleId: role.id, permissionId: p.id })) });
    await prisma.user.create({ data: { organizationId: org.id, roleId: role.id, email: 'admin@logisaar.in', name: 'Other Admin', passwordHash } });
    otherToken = await login('admin@logisaar.in', 'Report@1234', slug);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.scheduledReport.deleteMany({ where: { OR: [{ name: { contains: RUN } }, { createdById: { in: users } }] } });
      await prisma.customReport.deleteMany({ where: { name: { contains: RUN } } });
      await prisma.lead.deleteMany({ where: { organizationId: orgId, ...ourLeads } });
      await prisma.userSession.deleteMany({ where: { userId: { in: users } } });
      await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
      if (otherOrgId) await prisma.organization.delete({ where: { id: otherOrgId } });
    }
    await app?.close();
  });

  describe('custom report builder', () => {
    it('describes the allow-listed entities, limited to what the caller can read', async () => {
      const admin = await http().get(`${API}/reports/custom/entities`).set(auth(adminToken)).expect(200);
      expect(admin.body.map((e: { entity: string }) => e.entity)).toEqual(['leads', 'clients', 'projects', 'invoices', 'tasks']);
      const leads = admin.body.find((e: { entity: string }) => e.entity === 'leads');
      expect(leads.fields.map((f: { name: string }) => f.name)).toContain('estimatedValue');
      expect(leads.fields.map((f: { name: string }) => f.name)).not.toContain('passwordHash');
      expect(leads.fields.find((f: { name: string }) => f.name === 'status')).toMatchObject({ kind: 'enum', groupable: true });
    });

    it('runs plain and grouped reports with validated filters', async () => {
      const plain = await http()
        .post(`${API}/reports/custom/run`)
        .set(auth(adminToken))
        .send({ entity: 'leads', fields: ['name', 'status', 'estimatedValue'], filters: { name: { contains: RUN } } })
        .expect(200);
      expect(plain.body).toMatchObject({ entity: 'leads', groupBy: null, columns: ['name', 'status', 'estimatedValue'], rowCount: 3, truncated: false });
      expect(plain.body.rows).toEqual(
        expect.arrayContaining([{ name: `E2E CR B ${RUN}`, status: 'new', estimatedValue: '2500.50' }]),
      );

      const grouped = await http()
        .post(`${API}/reports/custom/run`)
        .set(auth(adminToken))
        .send({ entity: 'leads', fields: ['status', 'estimatedValue'], filters: { name: { contains: RUN }, estimatedValue: { gte: 500 } }, groupBy: 'status' })
        .expect(200);
      expect(grouped.body.columns).toEqual(['status', 'count', 'estimatedValue_sum']);
      expect(grouped.body.rows).toEqual([{ status: 'new', count: 2, estimatedValue_sum: '3500.50' }]);
    });

    it('rejects anything outside the allow-list (400)', async () => {
      const run = (body: object) => http().post(`${API}/reports/custom/run`).set(auth(adminToken)).send(body);
      await run({ entity: 'users', fields: ['email'] }).expect(400);
      await run({ entity: 'leads', fields: ['passwordHash'] }).expect(400);
      await run({ entity: 'leads', fields: ['name'], filters: { organizationId: orgId } }).expect(400);
      await run({ entity: 'leads', fields: ['name'], filters: { status: 'bogus' } }).expect(400);
      await run({ entity: 'leads', fields: ['name'], filters: { score: { contains: '1' } } }).expect(400);
      await run({ entity: 'leads', fields: ['name'], groupBy: 'createdAt' }).expect(400);
      await run({ entity: 'leads', fields: [] }).expect(400);
    });

    it('saves, lists, updates, runs, exports (CSV + PDF) and deletes a definition', async () => {
      const created = await http()
        .post(`${API}/reports/custom`)
        .set(auth(adminToken))
        .send({ name: `E2E Leads ${RUN}`, entity: 'leads', fields: ['name', 'source'], filters: { name: { contains: RUN } } })
        .expect(201);
      savedId = created.body.id;
      expect(created.body).toMatchObject({ name: `E2E Leads ${RUN}`, entity: 'leads', fields: ['name', 'source'], groupBy: null });

      const list = await http().get(`${API}/reports/custom`).query({ q: RUN }).set(auth(memberToken)).expect(200);
      expect(list.body.data.map((r: { id: string }) => r.id)).toContain(savedId);
      await http().get(`${API}/reports/custom/${savedId}`).set(auth(memberToken)).expect(200);

      const patched = await http().patch(`${API}/reports/custom/${savedId}`).set(auth(adminToken)).send({ fields: ['source', 'name'], groupBy: 'source' }).expect(200);
      expect(patched.body).toMatchObject({ fields: ['source', 'name'], groupBy: 'source' });
      await http().patch(`${API}/reports/custom/${savedId}`).set(auth(adminToken)).send({ fields: ['nope'] }).expect(400);

      const ran = await http().post(`${API}/reports/custom/${savedId}/run`).set(auth(memberToken)).expect(200);
      expect(ran.body.rows).toEqual([{ source: 'event', count: 2 }, { source: 'referral', count: 1 }]);

      const csv = await http().get(`${API}/reports/custom/${savedId}/export`).query({ format: 'csv' }).set(auth(adminToken)).expect(200);
      expect(csv.headers['content-type']).toMatch(/^text\/csv/);
      expect(csv.headers['content-disposition']).toMatch(new RegExp(`attachment; filename="e2e-leads-${RUN}-\\d{4}-\\d{2}-\\d{2}\\.csv"`));
      expect(csv.text).toBe('source,count\r\nevent,2\r\nreferral,1');

      const pdf = await http().get(`${API}/reports/custom/${savedId}/export`).query({ format: 'pdf' }).set(auth(adminToken)).buffer(true).parse(binary).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 4).toString()).toBe('%PDF');
      await http().get(`${API}/reports/custom/${savedId}/export`).query({ format: 'xlsx' }).set(auth(adminToken)).expect(400);

      const adHoc = await http()
        .post(`${API}/reports/custom/export`)
        .query({ format: 'csv' })
        .set(auth(adminToken))
        .send({ entity: 'leads', fields: ['name'], filters: { status: 'won', name: { contains: RUN } } })
        .expect(200);
      expect(adHoc.text).toBe(`name\r\nE2E CR C ${RUN}`);

      const runAndSave = await http().post(`${API}/reports/custom/run`).set(auth(adminToken)).send({ entity: 'leads', fields: ['name'], filters: { name: { contains: RUN } }, name: `E2E Temp ${RUN}` }).expect(200);
      expect(runAndSave.body.rowCount).toBe(3);
      expect(runAndSave.body.saved).toMatchObject({ name: `E2E Temp ${RUN}`, entity: 'leads' });
      await http().delete(`${API}/reports/custom/${runAndSave.body.saved.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/reports/custom/${runAndSave.body.saved.id}`).set(auth(adminToken)).expect(404);
    });

    it('enforces permissions (reports:read to run, reports:write to save, entity read permission)', async () => {
      const body = { entity: 'leads', fields: ['name'] };
      await http().get(`${API}/reports/custom/entities`).set(auth(devToken)).expect(403);
      await http().post(`${API}/reports/custom/run`).set(auth(devToken)).send(body).expect(403);
      await http().get(`${API}/reports/custom`).set(auth(devToken)).expect(403);
      await http().get(`${API}/reports/custom/${savedId}/export`).set(auth(devToken)).expect(403);
      await http().post(`${API}/reports/custom/run`).expect(401);

      // member: reports:read (+ leads:read) but no reports:write / reports:delete
      await http().post(`${API}/reports/custom/run`).set(auth(memberToken)).send(body).expect(200);
      await http().post(`${API}/reports/custom/run`).set(auth(memberToken)).send({ ...body, name: `E2E Nope ${RUN}` }).expect(403);
      await http().post(`${API}/reports/custom`).set(auth(memberToken)).send({ ...body, name: `E2E Nope ${RUN}` }).expect(403);
      await http().patch(`${API}/reports/custom/${savedId}`).set(auth(memberToken)).send({ name: 'x' }).expect(403);
      await http().delete(`${API}/reports/custom/${savedId}`).set(auth(memberToken)).expect(403);
      expect(await prisma.customReport.count({ where: { name: `E2E Nope ${RUN}` } })).toBe(0);

      // the other org's admin has reports:* + leads:read but not invoices:read
      await http().post(`${API}/reports/custom/run`).set(auth(otherToken)).send({ entity: 'invoices', fields: ['total'] }).expect(403);
    });
  });

  describe('scheduled reports', () => {
    const ids: Record<'sales' | 'custom' | 'future', string> = { sales: '', custom: '', future: '' };

    it('validates and creates schedules (reports:write)', async () => {
      const base = { recipients: [recipient('a'), recipient('b')], frequency: 'weekly' };
      const post = (token: string, body: object) => http().post(`${API}/reports/scheduled`).set(auth(token)).send(body);
      await post(adminToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'sales', filters: { rangeDays: 0 } }).expect(400);
      await post(adminToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'dashboard', filters: { rangeDays: 7 } }).expect(400);
      await post(adminToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'nope' }).expect(400);
      await post(adminToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'sales', recipients: ['not-an-email'] }).expect(400);
      await post(adminToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'custom', filters: { customReportId: '11111111-2222-4333-8444-555555555555' } }).expect(400);
      await post(memberToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'sales' }).expect(403);
      await post(devToken, { ...base, name: `E2E Bad ${RUN}`, reportType: 'sales' }).expect(403);

      const due = new Date(Date.now() - 60_000).toISOString();
      const sales = await post(adminToken, { ...base, name: `E2E Sales ${RUN}`, reportType: 'sales', filters: { rangeDays: 30 }, nextRunAt: due }).expect(201);
      expect(sales.body).toMatchObject({ reportType: 'sales', filters: { rangeDays: 30 }, format: 'csv', frequency: 'weekly', lastRunAt: null, nextRunAt: due });
      ids.sales = sales.body.id;

      const custom = await post(adminToken, {
        name: `E2E Custom ${RUN}`,
        reportType: 'custom',
        filters: { customReportId: savedId },
        recipients: [recipient('c')],
        frequency: 'daily',
        format: 'pdf',
        nextRunAt: due,
      }).expect(201);
      ids.custom = custom.body.id;

      const future = await post(adminToken, { name: `E2E Future ${RUN}`, reportType: 'dashboard', recipients: [recipient('d')], frequency: 'monthly' }).expect(201);
      ids.future = future.body.id;
      expect(new Date(future.body.nextRunAt).getTime()).toBeGreaterThan(Date.now() + 27 * 86_400_000);

      const list = await http().get(`${API}/reports/scheduled`).query({ q: RUN }).set(auth(memberToken)).expect(200);
      expect(list.body.data.map((r: { id: string }) => r.id).sort()).toEqual([ids.sales, ids.custom, ids.future].sort());
      const filtered = await http().get(`${API}/reports/scheduled`).query({ q: RUN, reportType: 'custom' }).set(auth(adminToken)).expect(200);
      expect(filtered.body.data.map((r: { id: string }) => r.id)).toEqual([ids.custom]);
      await http().get(`${API}/reports/scheduled`).set(auth(devToken)).expect(403);
    });

    it('the scheduler emails due reports exactly once, with the CSV / PDF attached', async () => {
      const scheduler = app.get(ScheduledReportsScheduler);
      const now = new Date();
      expect(await scheduler.tick(now)).toBeGreaterThanOrEqual(2);

      const [a, b] = [sentTo(recipient('a')), sentTo(recipient('b'))];
      expect(a).toHaveLength(1);
      expect(b).toHaveLength(1);
      expect(a[0]?.subject).toMatch(new RegExp(`^E2E Sales ${RUN} \\(\\d{4}-\\d{2}-\\d{2}\\)$`));
      expect(a[0]?.html).toContain('E2E Sales');
      const csv = a[0]?.attachments?.[0];
      expect(csv?.contentType).toBe('text/csv; charset=utf-8');
      expect(csv?.filename).toMatch(/\.csv$/);
      expect(csv?.content.toString('utf8')).toContain('# E2E Sales');

      const c = sentTo(recipient('c'));
      expect(c).toHaveLength(1);
      expect(c[0]?.attachments?.[0]?.contentType).toBe('application/pdf');
      expect(c[0]?.attachments?.[0]?.content.subarray(0, 4).toString()).toBe('%PDF');
      expect(c[0]?.html).toContain('<td style="padding:2px 8px">referral</td>'); // the saved report (grouped by source)
      expect(sentTo(recipient('d'))).toHaveLength(0);

      const row = (await http().get(`${API}/reports/scheduled/${ids.sales}`).set(auth(adminToken)).expect(200)).body;
      expect(row.lastRunAt).toBe(now.toISOString());
      expect(new Date(row.nextRunAt).getTime()).toBeGreaterThan(now.getTime());
      const daily = (await http().get(`${API}/reports/scheduled/${ids.custom}`).set(auth(adminToken)).expect(200)).body;
      expect(new Date(daily.nextRunAt).getTime() - now.getTime()).toBeLessThanOrEqual(86_400_000);

      await scheduler.tick(new Date(now.getTime() + 1000));
      expect(sentTo(recipient('a'))).toHaveLength(1);
      expect(sentTo(recipient('c'))).toHaveLength(1);
    });

    it('run-now emails immediately without moving the schedule; update and delete work', async () => {
      const before = (await http().get(`${API}/reports/scheduled/${ids.future}`).set(auth(adminToken)).expect(200)).body;
      await http().post(`${API}/reports/scheduled/${ids.future}/run`).set(auth(memberToken)).expect(403);
      const ran = await http().post(`${API}/reports/scheduled/${ids.future}/run`).set(auth(adminToken)).expect(200);
      expect(ran.body).toMatchObject({ id: ids.future, emailsQueued: 1, nextRunAt: before.nextRunAt });
      expect(ran.body.bytes).toBeGreaterThan(0);
      expect(sentTo(recipient('d'))).toHaveLength(1);
      expect(sentTo(recipient('d'))[0]?.attachments?.[0]?.content.toString()).toContain('metric,value');

      const patched = await http().patch(`${API}/reports/scheduled/${ids.future}`).set(auth(adminToken)).send({ reportType: 'invoices_ageing', format: 'pdf', recipients: [recipient('d'), recipient('e')] }).expect(200);
      expect(patched.body).toMatchObject({ reportType: 'invoices_ageing', format: 'pdf', filters: null, recipients: [recipient('d'), recipient('e')] });
      await http().patch(`${API}/reports/scheduled/${ids.future}`).set(auth(adminToken)).send({ filters: { rangeDays: 5 } }).expect(400);
      await http().patch(`${API}/reports/scheduled/${ids.future}`).set(auth(memberToken)).send({ name: 'x' }).expect(403);

      await http().delete(`${API}/reports/scheduled/${ids.future}`).set(auth(memberToken)).expect(403);
      await http().delete(`${API}/reports/scheduled/${ids.future}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/reports/scheduled/${ids.future}`).set(auth(adminToken)).expect(404);
    });

    it('a schedule whose creator was deactivated is skipped (never runs with someone else\'s access)', async () => {
      const member = await prisma.user.findFirstOrThrow({ where: { id: users[0] } });
      const row = await prisma.scheduledReport.create({
        data: { organizationId: orgId, name: `E2E Orphan ${RUN}`, reportType: 'sales', recipients: [recipient('f')], frequency: 'daily', nextRunAt: new Date(Date.now() - 1000), createdById: member.id },
      });
      await prisma.user.update({ where: { id: member.id }, data: { status: 'suspended' } });
      await app.get(ScheduledReportsScheduler).tick(new Date());
      expect(sentTo(recipient('f'))).toHaveLength(0);
      const after = await prisma.scheduledReport.findUniqueOrThrow({ where: { id: row.id } });
      expect(after.nextRunAt.getTime()).toBeGreaterThan(Date.now()); // claimed and advanced, not retried in a loop
      await prisma.user.update({ where: { id: member.id }, data: { status: 'active' } });
    });

    it('another organization sees none of it', async () => {
      const customList = await http().get(`${API}/reports/custom`).set(auth(otherToken)).expect(200);
      expect(customList.body.data).toEqual([]);
      await http().get(`${API}/reports/custom/${savedId}`).set(auth(otherToken)).expect(404);
      await http().post(`${API}/reports/custom/${savedId}/run`).set(auth(otherToken)).expect(404);
      await http().get(`${API}/reports/custom/${savedId}/export`).set(auth(otherToken)).expect(404);
      await http().patch(`${API}/reports/custom/${savedId}`).set(auth(otherToken)).send({ name: 'hijack' }).expect(404);
      await http().delete(`${API}/reports/custom/${savedId}`).set(auth(otherToken)).expect(404);

      const leads = await http().post(`${API}/reports/custom/run`).set(auth(otherToken)).send({ entity: 'leads', fields: ['name'], filters: { name: { contains: RUN } } }).expect(200);
      expect(leads.body.rowCount).toBe(0);

      const scheduled = await http().get(`${API}/reports/scheduled`).set(auth(otherToken)).expect(200);
      expect(scheduled.body.data).toEqual([]);
      await http().get(`${API}/reports/scheduled/${ids.sales}`).set(auth(otherToken)).expect(404);
      await http().post(`${API}/reports/scheduled/${ids.sales}/run`).set(auth(otherToken)).expect(404);
      await http().delete(`${API}/reports/scheduled/${ids.sales}`).set(auth(otherToken)).expect(404);
      // cannot point a schedule at another org's saved custom report
      await http()
        .post(`${API}/reports/scheduled`)
        .set(auth(otherToken))
        .send({ name: `E2E Steal ${RUN}`, reportType: 'custom', filters: { customReportId: savedId }, recipients: [recipient('x')], frequency: 'daily' })
        .expect(400);
    });
  });
});
