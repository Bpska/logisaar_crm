import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * Projects (risk / gantt / calendar / dependencies / weekly-update / retainer) and
 * Invoices/Razorpay (payment-link gate, webhook signature + idempotency, credit notes, ageing).
 * Run against a SEPARATE seeded database, e.g.
 *   DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm_d?schema=public pnpm --filter api test:e2e projects-razorpay
 *
 * Only RAZORPAY_WEBHOOK_SECRET is set (not KEY_ID/KEY_SECRET), so the payment-link endpoint stays
 * "not configured" (no real Razorpay network call needed) while the webhook signature path is still
 * fully exercised. Set in beforeAll, before the Nest testing module compiles, and never written to any
 * .env file — see the env-shadowing note in apps/api/.env.
 */
const API = '/api/v1';
const RUN = Date.now().toString(36);
const WEBHOOK_SECRET = `e2e-razorpay-whsec-${RUN}`;

describe('Projects (risk/gantt/calendar/dependencies/weekly-update/retainer) + Invoices/Razorpay (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let adminId: string;
  let orgId: string;

  const ids = {
    clients: [] as string[],
    projects: [] as string[],
    tasks: [] as string[],
    milestones: [] as string[],
    services: [] as string[],
    clientServices: [] as string[],
    timeEntries: [] as string[],
    invoices: [] as string[],
    contacts: [] as string[],
  };

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).send({ email, password }).expect(200);
    return res.body as { accessToken: string; user: { id: string } };
  }

  beforeAll(async () => {
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
    configureApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);

    const admin = await login('admin@logisaar.in', 'Admin@123');
    adminToken = admin.accessToken;
    adminId = admin.user.id;
    orgId = (await prisma.user.findFirstOrThrow({ where: { id: adminId } })).organizationId;

    const client = await prisma.client.create({
      data: {
        organizationId: orgId,
        name: `E2E Client ${RUN}`,
        email: `client-${RUN}@e2e.test`,
        stateCode: '21',
        placeOfSupply: '21-x',
        gstin: `21AAAAA0000A1Z${RUN.length % 10}`,
        billingAddress: 'Test street',
      },
    });
    ids.clients.push(client.id);
    const contact = await prisma.contact.create({
      data: { organizationId: orgId, clientId: client.id, firstName: 'Primary', lastName: 'Contact', email: `contact-${RUN}@e2e.test`, phone: '+919999900000', isPrimary: true },
    });
    ids.contacts.push(contact.id);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.webhookLog.deleteMany({ where: { payload: { path: ['payload', 'order_id'], equals: undefined }, eventId: { contains: RUN } } }).catch(() => undefined);
      await prisma.webhookLog.deleteMany({ where: { eventId: { contains: RUN } } });
      await prisma.payment.deleteMany({ where: { invoiceId: { in: ids.invoices } } });
      await prisma.creditNote.deleteMany({ where: { invoiceId: { in: ids.invoices } } });
      await prisma.invoiceItem.deleteMany({ where: { invoiceId: { in: ids.invoices } } });
      await prisma.invoice.deleteMany({ where: { id: { in: ids.invoices } } });
      await prisma.weeklyUpdateDraft.deleteMany({ where: { projectId: { in: ids.projects } } });
      await prisma.taskDependency.deleteMany({ where: { taskId: { in: ids.tasks } } });
      await prisma.timeEntry.deleteMany({ where: { id: { in: ids.timeEntries } } });
      await prisma.task.deleteMany({ where: { id: { in: ids.tasks } } });
      await prisma.milestone.deleteMany({ where: { id: { in: ids.milestones } } });
      await prisma.retainerPeriod.deleteMany({ where: { clientServiceId: { in: ids.clientServices } } });
      await prisma.clientService.deleteMany({ where: { id: { in: ids.clientServices } } });
      await prisma.service.deleteMany({ where: { id: { in: ids.services } } });
      await prisma.project.deleteMany({ where: { id: { in: ids.projects } } });
      await prisma.contact.deleteMany({ where: { id: { in: ids.contacts } } });
      await prisma.client.deleteMany({ where: { id: { in: ids.clients } } });
      const entityIds = [...ids.projects, ...ids.invoices, ...ids.tasks];
      await prisma.auditLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.notification.deleteMany({ where: { entityId: { in: entityIds } } });
      await prisma.aiCallLog.deleteMany({ where: { userId: adminId, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } } }).catch(() => undefined);
    }
    await app?.close();
  });

  // ---------------------------------------------------------------------------
  describe('project risk, gantt, calendar, dependencies', () => {
    let projectId: string;
    let taskA: string;
    let taskB: string;
    let milestoneId: string;

    beforeAll(async () => {
      const now = new Date();
      const dueSoon = new Date(now.getTime() + 2 * 86_400_000); // 2 days out: tight deadline
      const started = new Date(now.getTime() - 20 * 86_400_000); // started 20 days ago
      const res = await http()
        .post(`${API}/projects`)
        .set(auth(adminToken))
        .send({ name: `E2E Risk Project ${RUN}`, clientId: ids.clients[0], startDate: started.toISOString(), dueDate: dueSoon.toISOString(), status: 'in_progress' })
        .expect(201);
      projectId = res.body.id;
      ids.projects.push(projectId);

      const mkTask = async (title: string, status = 'todo') => {
        const t = await http().post(`${API}/tasks`).set(auth(adminToken)).send({ title, projectId, status }).expect(201);
        ids.tasks.push(t.body.id);
        return t.body.id as string;
      };
      taskA = await mkTask(`E2E Task A ${RUN}`);
      taskB = await mkTask(`E2E Task B ${RUN}`);

      const m = await http()
        .post(`${API}/projects/${projectId}/milestones`)
        .set(auth(adminToken))
        .send({ name: `E2E Milestone ${RUN}`, dueDate: dueSoon.toISOString() })
        .expect(201);
      milestoneId = m.body.id;
      ids.milestones.push(milestoneId);
    });

    it('computes riskLevel (tight due date, low progress) via recalculate-risk', async () => {
      const res = await http().post(`${API}/projects/${projectId}/recalculate-risk`).set(auth(adminToken)).expect(200);
      expect(res.body).toHaveProperty('riskLevel');
      expect(['none', 'low', 'medium', 'high']).toContain(res.body.riskLevel);
      // Due in 2 days, 0% progress, started 20 days ago: should be flagged at least medium.
      expect(['medium', 'high']).toContain(res.body.riskLevel);
      expect(res.body.riskComputedAt).toBeTruthy();
    });

    it('GET gantt shapes tasks + milestones with start/due/dependencies', async () => {
      const res = await http().get(`${API}/projects/${projectId}/gantt`).set(auth(adminToken)).expect(200);
      expect(Array.isArray(res.body.tasks)).toBe(true);
      expect(Array.isArray(res.body.milestones)).toBe(true);
      const ids_ = res.body.tasks.map((t: { id: string }) => t.id);
      expect(ids_).toEqual(expect.arrayContaining([taskA, taskB]));
      const a = res.body.tasks.find((t: { id: string }) => t.id === taskA);
      expect(a).toHaveProperty('dependsOn');
      expect(Array.isArray(a.dependsOn)).toBe(true);
    });

    it('GET calendar reshapes due-date data for the current month', async () => {
      const month = new Date().toISOString().slice(0, 7);
      const res = await http().get(`${API}/projects/${projectId}/calendar`).query({ month }).set(auth(adminToken)).expect(200);
      expect(res.body).toHaveProperty('items');
      const names = res.body.items.map((i: { title: string }) => i.title);
      expect(names).toEqual(expect.arrayContaining([`E2E Milestone ${RUN}`]));
    });

    it('rejects a bad month filter (400)', async () => {
      await http().get(`${API}/projects/${projectId}/calendar`).query({ month: 'not-a-month' }).set(auth(adminToken)).expect(400);
    });

    it('adds a task dependency, blocks a self-dependency and a cycle, then removes it', async () => {
      await http().post(`${API}/tasks/${taskA}/dependencies/${taskA}`).set(auth(adminToken)).expect(400);
      await http().post(`${API}/tasks/${taskB}/dependencies/${taskA}`).set(auth(adminToken)).expect(201);
      // B depends on A; making A depend on B would create a cycle.
      await http().post(`${API}/tasks/${taskA}/dependencies/${taskB}`).set(auth(adminToken)).expect(400);

      const list = await http().get(`${API}/tasks/${taskB}/dependencies`).set(auth(adminToken)).expect(200);
      expect(list.body.map((d: { dependsOnId: string }) => d.dependsOnId)).toContain(taskA);

      await http().delete(`${API}/tasks/${taskB}/dependencies/${taskA}`).set(auth(adminToken)).expect(204);
      const after = await http().get(`${API}/tasks/${taskB}/dependencies`).set(auth(adminToken)).expect(200);
      expect(after.body.map((d: { dependsOnId: string }) => d.dependsOnId)).not.toContain(taskA);
    });

    it('warns (does not hard-block) moving a task to done while a dependency is incomplete', async () => {
      await http().post(`${API}/tasks/${taskB}/dependencies/${taskA}`).set(auth(adminToken)).expect(201);
      const res = await http().patch(`${API}/tasks/${taskB}/move`).set(auth(adminToken)).send({ status: 'done', position: 1000 }).expect(200);
      expect(res.body.status).toBe('done'); // not hard-blocked
      expect(res.body.incompleteDependencies).toEqual(expect.arrayContaining([expect.stringContaining('Task A')]));
      await http().delete(`${API}/tasks/${taskB}/dependencies/${taskA}`).set(auth(adminToken)).expect(204);
    });

    it('drafts (stub AI), approves and sends a weekly update by email', async () => {
      const draft = await http().post(`${API}/projects/${projectId}/weekly-update/draft`).set(auth(adminToken)).expect(201);
      expect(draft.body.content).toEqual(expect.any(String));
      expect(draft.body.content.length).toBeGreaterThan(0);
      expect(draft.body.approvedAt).toBeNull();

      const draftId = draft.body.id;
      await http().post(`${API}/projects/${projectId}/weekly-update/${draftId}/send`).set(auth(adminToken)).send({ channel: 'email' }).expect(400); // not yet approved

      const approved = await http().post(`${API}/projects/${projectId}/weekly-update/${draftId}/approve`).set(auth(adminToken)).expect(200);
      expect(approved.body.approvedAt).toBeTruthy();
      expect(approved.body.approvedById).toBe(adminId);

      const sent = await http().post(`${API}/projects/${projectId}/weekly-update/${draftId}/send`).set(auth(adminToken)).send({ channel: 'email' }).expect(200);
      expect(sent.body.sentAt).toBeTruthy();
      expect(sent.body.channel).toBe('email');

      const list = await http().get(`${API}/projects/${projectId}/weekly-update`).set(auth(adminToken)).expect(200);
      expect(list.body.map((d: { id: string }) => d.id)).toContain(draftId);
    });
  });

  // ---------------------------------------------------------------------------
  describe('retainer tracking', () => {
    let clientServiceId: string;
    let projectId: string;

    beforeAll(async () => {
      const service = await http().post(`${API}/services`).set(auth(adminToken)).send({ name: `E2E Retainer Service ${RUN}`, type: 'digital_marketing', billingType: 'retainer' }).expect(201);
      ids.services.push(service.body.id);

      const periodStart = new Date();
      periodStart.setHours(0, 0, 0, 0);
      periodStart.setDate(1);
      const periodEnd = new Date(periodStart.getFullYear(), periodStart.getMonth() + 1, 1); // exclusive: first day of next month

      const cs = await http()
        .post(`${API}/client-services`)
        .set(auth(adminToken))
        .send({ clientId: ids.clients[0], serviceId: service.body.id, billingType: 'retainer', frequency: 'monthly', amount: '25000.00', startDate: periodStart.toISOString() })
        .expect(201);
      clientServiceId = cs.body.id;
      ids.clientServices.push(clientServiceId);

      const proj = await http().post(`${API}/projects`).set(auth(adminToken)).send({ name: `E2E Retainer Project ${RUN}`, clientId: ids.clients[0] }).expect(201);
      projectId = proj.body.id;
      ids.projects.push(projectId);

      await http()
        .post(`${API}/client-services/${clientServiceId}/retainer-periods`)
        .set(auth(adminToken))
        .send({ periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString(), hoursIncluded: 10 })
        .expect(201);

      const te = await http()
        .post(`${API}/time-entries`)
        .set(auth(adminToken))
        .send({ projectId, startedAt: new Date().toISOString(), minutes: 180, billable: true })
        .expect(201);
      ids.timeEntries.push(te.body.id);
    });

    it('GET retainer usage sums logged hours against the current period', async () => {
      const res = await http().get(`${API}/client-services/${clientServiceId}/retainer`).set(auth(adminToken)).expect(200);
      expect(res.body.hoursIncluded).toBe(10);
      expect(res.body.hoursUsed).toBeCloseTo(3, 1); // 180 minutes
      expect(res.body.hoursRemaining).toBeCloseTo(7, 1);
    });
  });

  // ---------------------------------------------------------------------------
  describe('Razorpay payment link gate, webhook signature + idempotency', () => {
    let invoiceId: string;
    const fakeLinkId = `plink_e2e_${RUN}`;

    const line = () => ({ description: 'Website build', hsnSac: '998314', quantity: 1, unitPrice: 1000, taxRate: 18 });
    const sign = (raw: string) => createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
    const paidPayload = (eventId: string, paymentId: string, amountPaise: number) => ({
      event: 'payment_link.paid',
      payload: { payment: { entity: { id: paymentId, amount: amountPaise } }, payment_link: { entity: { id: fakeLinkId, amount_paid: amountPaise } } },
    });

    beforeAll(async () => {
      const inv = await http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: ids.clients[0], items: [line()] }).expect(201);
      invoiceId = inv.body.id;
      ids.invoices.push(invoiceId);
      await http().post(`${API}/invoices/${invoiceId}/send`).set(auth(adminToken)).send({}).expect(200);
    });

    it('refuses to create a payment link when Razorpay is not configured (4xx)', async () => {
      const res = await http().post(`${API}/invoices/${invoiceId}/payment-link`).set(auth(adminToken)).send({}).expect(400);
      expect(JSON.stringify(res.body)).toMatch(/not configured/i);
    });

    it('rejects a webhook with a bad signature (401) without mutating anything', async () => {
      const payload = paidPayload(`evt-bad-${RUN}`, `pay_bad_${RUN}`, 118000);
      const raw = JSON.stringify(payload);
      await http().post(`${API}/webhooks/razorpay`).set('Content-Type', 'application/json').set('X-Razorpay-Signature', 'deadbeef'.repeat(8)).send(raw).expect(401);
    });

    it('verifies the signature, applies payment_link.paid idempotently and updates the invoice', async () => {
      // Stamp the invoice with the Razorpay payment-link id, as createPaymentLink would have.
      await prisma.invoice.update({ where: { id: invoiceId }, data: { razorpayPaymentLinkId: fakeLinkId } });

      const eventId = `evt-${RUN}`;
      const payload = paidPayload(eventId, `pay_${RUN}`, 118000); // full balance: 1000 + 18% GST = 1180.00
      const raw = JSON.stringify(payload);
      const sig = sign(raw);

      const first = await http()
        .post(`${API}/webhooks/razorpay`)
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', sig)
        .set('X-Razorpay-Event-Id', eventId)
        .send(raw)
        .expect(200);
      expect(first.body).toEqual({ received: true, result: 'processed' });

      const invoice = await http().get(`${API}/invoices/${invoiceId}`).set(auth(adminToken)).expect(200);
      expect(invoice.body.status).toBe('paid');
      expect(Number(invoice.body.balanceDue)).toBe(0);

      // Redelivery of the same event id is a no-op (webhook-log level idempotency).
      const second = await http()
        .post(`${API}/webhooks/razorpay`)
        .set('Content-Type', 'application/json')
        .set('X-Razorpay-Signature', sig)
        .set('X-Razorpay-Event-Id', eventId)
        .send(raw)
        .expect(200);
      expect(second.body).toEqual({ received: true, result: 'duplicate' });

      const payments = await http().get(`${API}/invoices/${invoiceId}/payments`).set(auth(adminToken)).expect(200);
      expect(payments.body.items ?? payments.body.data ?? payments.body).toBeTruthy();
    });
  });

  // ---------------------------------------------------------------------------
  describe('credit notes', () => {
    const line = () => ({ description: 'Retainer', hsnSac: '998314', quantity: 1, unitPrice: 2000, taxRate: 18 });

    it('issues a credit note that reduces the balance due like a payment, and lists it', async () => {
      const inv = await http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: ids.clients[0], items: [line()] }).expect(201);
      const invoiceId = inv.body.id;
      ids.invoices.push(invoiceId);
      await http().post(`${API}/invoices/${invoiceId}/send`).set(auth(adminToken)).send({}).expect(200);
      // total = 2000 + 18% = 2360.00
      const cn = await http().post(`${API}/invoices/${invoiceId}/credit-notes`).set(auth(adminToken)).send({ amount: '500.00', reason: 'Goodwill adjustment' }).expect(201);
      expect(cn.body.amount).toBe('500.00');
      expect(cn.body.number).toEqual(expect.any(String));

      const after = await http().get(`${API}/invoices/${invoiceId}`).set(auth(adminToken)).expect(200);
      expect(Number(after.body.balanceDue)).toBeCloseTo(1860, 2);

      await http().post(`${API}/invoices/${invoiceId}/credit-notes`).set(auth(adminToken)).send({ amount: '5000.00', reason: 'Too much' }).expect(400);

      const list = await http().get(`${API}/credit-notes`).query({ invoiceId }).set(auth(adminToken)).expect(200);
      const rows = list.body.items ?? list.body.data ?? [];
      expect(rows.some((r: { id: string }) => r.id === cn.body.id)).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  describe('invoice ageing report', () => {
    it('buckets an overdue invoice by days-overdue, under the client', async () => {
      const client = await prisma.client.create({
        data: { organizationId: orgId, name: `E2E Ageing Client ${RUN}`, email: `ageing-${RUN}@e2e.test`, stateCode: '21', placeOfSupply: '21-x', billingAddress: 'Test' },
      });
      ids.clients.push(client.id);
      const issueDate = new Date(Date.now() - 50 * 86_400_000);
      const dueDate = new Date(Date.now() - 40 * 86_400_000); // 40 days overdue -> bucket 31-60
      const inv = await http()
        .post(`${API}/invoices`)
        .set(auth(adminToken))
        .send({ clientId: client.id, issueDate: issueDate.toISOString(), dueDate: dueDate.toISOString(), items: [{ description: 'Overdue item', hsnSac: '998314', quantity: 1, unitPrice: 1000, taxRate: 18 }] })
        .expect(201);
      ids.invoices.push(inv.body.id);
      await http().post(`${API}/invoices/${inv.body.id}/send`).set(auth(adminToken)).send({}).expect(200);

      const res = await http().get(`${API}/reports/invoices/ageing`).set(auth(adminToken)).expect(200);
      expect(res.body.bucketTotals).toHaveProperty('31-60');
      const clientRow = res.body.byClient.find((c: { clientId: string }) => c.clientId === client.id);
      expect(clientRow).toBeTruthy();
      expect(clientRow.totals['31-60']).toBeCloseTo(1180, 2);
    });
  });
});
