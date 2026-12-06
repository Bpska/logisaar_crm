import type { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { InvoicesService } from '../src/modules/invoices/invoices.service';
import { RecurringInvoicesService } from '../src/modules/recurring-invoices/recurring-invoices.service';
import { financialYear } from '../src/modules/invoices/lib/invoice-number';

const API = '/api/v1';
const RUN = Date.now().toString(36);

/** Invoices, taxes, recurring invoices, settings and the client portal (real Postgres, no Redis). */
describe('Finance + portal (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let orgId: string;
  let originalOrgSettings: { prefix: string; gstin: string | null };

  const ids = {
    clients: [] as string[],
    users: [] as string[],
    invoices: [] as string[],
    taxes: [] as string[],
    recurring: [] as string[],
    projects: [] as string[],
    milestones: [] as string[],
    files: [] as string[],
  };
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const res = await http().post(`${API}/auth/login`).send({ email, password }).expect(200);
    return res.body as { accessToken: string };
  }

  let clientX: string; // Odisha (21): intra-state with the seeded org
  let clientY: string; // Karnataka (29): inter-state
  let portalX: string;
  let portalY: string;
  let projectX: string;
  let projectY: string;
  let milestoneX: string;
  let milestoneY: string;
  const fy = financialYear(new Date()).label;

  async function createInvoice(body: Record<string, unknown>) {
    const res = await http().post(`${API}/invoices`).set(auth(adminToken)).send(body).expect(201);
    ids.invoices.push(res.body.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return res.body as Record<string, any>;
  }
  const line = (over: Record<string, unknown> = {}) => ({ description: 'Website build', hsnSac: '998314', quantity: 1, unitPrice: 100000, taxRate: 18, ...over });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    adminToken = (await login('admin@logisaar.in', 'Admin@123')).accessToken;

    const org = await prisma.organization.findFirstOrThrow({ where: { slug: 'logisaar' } });
    orgId = org.id;
    originalOrgSettings = { prefix: org.invoicePrefix, gstin: org.gstin };
    const O = { organizationId: orgId };

    const mkClient = async (name: string, stateCode: string, email: string) =>
      (
        await prisma.client.create({
          data: { ...O, name: `${name} ${RUN}`, email, stateCode, placeOfSupply: `${stateCode}-x`, gstin: `${stateCode}AAAAA0000A1Z5`, billingAddress: 'Test street', portalEnabled: true },
        })
      ).id;
    clientX = await mkClient('E2E Client X', '21', `x-${RUN}@e2e.test`);
    clientY = await mkClient('E2E Client Y', '29', `y-${RUN}@e2e.test`);
    ids.clients.push(clientX, clientY);

    const clientRole = await prisma.role.findFirstOrThrow({ where: { ...O, name: 'client' } });
    const hash = await bcrypt.hash('Portal@123', 10);
    const mkUser = async (clientId: string, email: string) =>
      (await prisma.user.create({ data: { ...O, roleId: clientRole.id, clientId, email, name: 'Portal Person', passwordHash: hash, isPortalUser: true } })).id;
    ids.users.push(await mkUser(clientX, `px-${RUN}@e2e.test`), await mkUser(clientY, `py-${RUN}@e2e.test`));
    portalX = (await login(`px-${RUN}@e2e.test`, 'Portal@123')).accessToken;
    portalY = (await login(`py-${RUN}@e2e.test`, 'Portal@123')).accessToken;

    const mkProject = async (clientId: string, name: string) =>
      (await prisma.project.create({ data: { ...O, clientId, name: `${name} ${RUN}`, progressPercent: 40, status: 'in_progress' } })).id;
    projectX = await mkProject(clientX, 'Project X');
    projectY = await mkProject(clientY, 'Project Y');
    const hiddenProject = await prisma.project.create({ data: { ...O, clientId: clientX, name: `Hidden ${RUN}`, isClientVisible: false } });
    ids.projects.push(projectX, projectY, hiddenProject.id);
    const mkMilestone = async (projectId: string, name: string, approvalStatus: 'pending' | 'not_required') =>
      (await prisma.milestone.create({ data: { ...O, projectId, name, approvalStatus, position: 1 } })).id;
    milestoneX = await mkMilestone(projectX, `Design sign-off X ${RUN}`, 'pending');
    milestoneY = await mkMilestone(projectY, `Design sign-off Y ${RUN}`, 'pending');
    ids.milestones.push(milestoneX, milestoneY, await mkMilestone(projectX, 'Internal step', 'not_required'));

    const mkFile = async (entityType: 'client' | 'project', entityId: string, originalName: string, isClientVisible: boolean) =>
      (
        await prisma.file.create({
          data: { ...O, entityType, entityId, originalName, fileName: `${RUN}-${originalName}`, mimeType: 'application/pdf', sizeBytes: 1234, bucket: 'e2e', storageKey: `${RUN}/${originalName}`, isClientVisible },
        })
      ).id;
    ids.files.push(
      await mkFile('client', clientX, `x-visible-${RUN}.pdf`, true),
      await mkFile('project', projectX, `x-project-${RUN}.pdf`, true),
      await mkFile('client', clientX, `x-internal-${RUN}.pdf`, false),
      await mkFile('client', clientY, `y-visible-${RUN}.pdf`, true),
    );
  });

  afterAll(async () => {
    if (prisma) {
      const all = [...ids.invoices, ...ids.recurring, ...ids.taxes, ...ids.milestones, ...ids.clients, ...ids.projects];
      // invoices generated by the recurring processor
      const generated = await prisma.invoice.findMany({ where: { recurringInvoiceId: { in: ids.recurring } }, select: { id: true } });
      const invoiceIds = [...ids.invoices, ...generated.map((i) => i.id)];
      await prisma.payment.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
      await prisma.invoiceItem.deleteMany({ where: { invoiceId: { in: invoiceIds } } });
      await prisma.invoice.deleteMany({ where: { id: { in: invoiceIds } } });
      await prisma.recurringInvoiceItem.deleteMany({ where: { recurringInvoiceId: { in: ids.recurring } } });
      await prisma.recurringInvoice.deleteMany({ where: { id: { in: ids.recurring } } });
      await prisma.tax.deleteMany({ where: { OR: [{ id: { in: ids.taxes } }, { name: { startsWith: `E2E GST ${RUN}` } }] } });
      await prisma.message.deleteMany({ where: { conversation: { clientId: { in: ids.clients } } } });
      await prisma.conversation.deleteMany({ where: { clientId: { in: ids.clients } } });
      await prisma.file.deleteMany({ where: { id: { in: ids.files } } });
      await prisma.milestone.deleteMany({ where: { id: { in: ids.milestones } } });
      await prisma.project.deleteMany({ where: { id: { in: ids.projects } } });
      await prisma.user.deleteMany({ where: { id: { in: ids.users } } });
      await prisma.client.deleteMany({ where: { id: { in: ids.clients } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: [...all, ...invoiceIds, ...ids.users] } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: ids.milestones } } });
      await prisma.notification.deleteMany({ where: { entityId: { in: ids.milestones } } });
      await prisma.organization.update({ where: { id: orgId }, data: { invoicePrefix: originalOrgSettings.prefix, gstin: originalOrgSettings.gstin } });
    }
    await app?.close();
  });

  // ---------------------------------------------------------------------------
  describe('settings', () => {
    it('GET/PATCH /settings/organization', async () => {
      const got = await http().get(`${API}/settings/organization`).set(auth(adminToken)).expect(200);
      expect(got.body).toMatchObject({ slug: 'logisaar', stateCode: '21' });
      const res = await http()
        .patch(`${API}/settings/organization`)
        .set(auth(adminToken))
        .send({ invoicePrefix: 'lt', gstin: '21AAACL1234A1Z5', settings: { e2e: RUN } })
        .expect(200);
      expect(res.body).toMatchObject({ invoicePrefix: 'LT', gstin: '21AAACL1234A1Z5' });
      expect(res.body.settings).toMatchObject({ e2e: RUN, defaultPaymentTermsDays: 15 });
      const audit = await prisma.auditLog.findFirst({ where: { organizationId: orgId, entityType: 'organization', action: 'update' }, orderBy: { createdAt: 'desc' } });
      expect(audit?.after).toMatchObject({ invoicePrefix: 'LT' });
    });

    it('validates input and blocks portal users', async () => {
      await http().patch(`${API}/settings/organization`).set(auth(adminToken)).send({ gstin: 'nope' }).expect(400);
      await http().patch(`${API}/settings/organization`).set(auth(adminToken)).send({ stateCode: '9' }).expect(400);
      await http().get(`${API}/settings/organization`).set(auth(portalX)).expect(403);
      await http().get(`${API}/settings/organization`).expect(401);
    });
  });

  // ---------------------------------------------------------------------------
  describe('taxes', () => {
    it('CRUD with soft delete and name re-use', async () => {
      const name = `E2E GST ${RUN}`;
      const created = await http().post(`${API}/taxes`).set(auth(adminToken)).send({ name, rate: 9, type: 'cgst', hsnSac: '998314' }).expect(201);
      ids.taxes.push(created.body.id);
      expect(created.body).toMatchObject({ name, rate: '9.00', type: 'cgst', isActive: true });
      await http().post(`${API}/taxes`).set(auth(adminToken)).send({ name, rate: 9, type: 'cgst' }).expect(409);
      await http().post(`${API}/taxes`).set(auth(adminToken)).send({ name: `${name} bad`, rate: 150, type: 'cgst' }).expect(400);
      const patched = await http().patch(`${API}/taxes/${created.body.id}`).set(auth(adminToken)).send({ rate: '2.5', isActive: false }).expect(200);
      expect(patched.body).toMatchObject({ rate: '2.50', isActive: false });
      const list = await http().get(`${API}/taxes`).query({ q: name, type: 'cgst' }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((t: { id: string }) => t.id)).toContain(created.body.id);
      await http().delete(`${API}/taxes/${created.body.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/taxes/${created.body.id}`).set(auth(adminToken)).expect(404);
      const again = await http().post(`${API}/taxes`).set(auth(adminToken)).send({ name, rate: 9, type: 'cgst' }).expect(201);
      ids.taxes.push(again.body.id);
      await http().get(`${API}/taxes`).set(auth(portalX)).expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('invoices: GST, numbering', () => {
    it('intra-state (Odisha -> Odisha): CGST + SGST, FY-numbered', async () => {
      const inv = await createInvoice({ clientId: clientX, items: [line(), line({ description: 'Hosting', unitPrice: '2500.50', quantity: 2, taxRate: 12 })] });
      expect(inv.invoiceNumber).toMatch(new RegExp(`^LT/${fy}/\\d{4}$`));
      expect(inv).toMatchObject({
        status: 'draft', isInterState: false, placeOfSupply: '21-Odisha', subtotal: '105001.00',
        cgstTotal: '9300.06', sgstTotal: '9300.06', igstTotal: '0.00', taxTotal: '18600.12', total: '123601.12',
        amountPaid: '0.00', balanceDue: '123601.12', billingStateCode: '21',
      });
      expect(inv.items).toHaveLength(2);
      expect(inv.items[1]).toMatchObject({ taxableAmount: '5001.00', taxRate: '12.00', cgstAmount: '300.06', sgstAmount: '300.06', igstAmount: '0.00', total: '5601.12' });
      expect(inv.client).toMatchObject({ id: clientX });
      const audit = await prisma.auditLog.findFirst({ where: { entityId: inv.id, action: 'create', entityType: 'invoice' } });
      expect(audit).toBeTruthy();
    });

    it('inter-state (Odisha -> Karnataka): IGST only', async () => {
      const inv = await createInvoice({ clientId: clientY, items: [line()] });
      expect(inv).toMatchObject({ isInterState: true, placeOfSupply: '29-Karnataka', cgstTotal: '0.00', sgstTotal: '0.00', igstTotal: '18000.00', total: '118000.00' });
    });

    it('explicit placeOfSupply override flips the tax type', async () => {
      const inv = await createInvoice({ clientId: clientY, placeOfSupply: '21', items: [line()] });
      expect(inv).toMatchObject({ isInterState: false, cgstTotal: '9000.00', sgstTotal: '9000.00', igstTotal: '0.00' });
    });

    it('numbers are unique and gap-free under concurrent creation', async () => {
      const results = await Promise.all(Array.from({ length: 6 }, () => http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: clientX, items: [line({ unitPrice: 10 })] })));
      results.forEach((r) => {
        expect(r.status).toBe(201);
        ids.invoices.push(r.body.id);
      });
      const seqs = results.map((r) => Number((r.body.invoiceNumber as string).split('/')[2])).sort((a, b) => a - b);
      expect(new Set(seqs).size).toBe(6);
      expect(seqs[5]! - seqs[0]!).toBe(5);
    });

    it('sequence restarts on 1 April (Indian FY boundary)', async () => {
      const before = await createInvoice({ clientId: clientX, issueDate: '2027-03-31T10:00:00Z', items: [line({ unitPrice: 1 })] });
      const after = await createInvoice({ clientId: clientX, issueDate: '2027-04-01T10:00:00Z', items: [line({ unitPrice: 1 })] });
      expect(before.invoiceNumber).toMatch(/^LT\/2026-27\/\d{4}$/);
      expect(after.invoiceNumber).toBe('LT/2027-28/0001');
      const next = await createInvoice({ clientId: clientX, issueDate: '2027-04-02T10:00:00Z', items: [line({ unitPrice: 1 })] });
      expect(next.invoiceNumber).toBe('LT/2027-28/0002');
    });

    it('validates input', async () => {
      await http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: clientX, items: [] }).expect(400);
      await http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: '99999999-9999-4999-8999-999999999999', items: [line()] }).expect(400);
      await http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: clientX, items: [line({ taxRate: 101 })] }).expect(400);
      await http().post(`${API}/invoices`).set(auth(adminToken)).send({ clientId: clientX, items: [line({ discount: '999999' })] }).expect(400);
      await http().get(`${API}/invoices/not-a-uuid`).set(auth(adminToken)).expect(400);
      await http().get(`${API}/invoices/99999999-9999-4999-8999-999999999999`).set(auth(adminToken)).expect(404);
    });

    it('drafts are editable (totals recomputed, number kept); sent invoices are not', async () => {
      const inv = await createInvoice({ clientId: clientX, items: [line({ unitPrice: 1000 })] });
      const edited = await http().patch(`${API}/invoices/${inv.id}`).set(auth(adminToken)).send({ clientId: clientY, items: [line({ unitPrice: 2000 })] }).expect(200);
      expect(edited.body).toMatchObject({ invoiceNumber: inv.invoiceNumber, isInterState: true, igstTotal: '360.00', total: '2360.00' });
      expect(edited.body.items).toHaveLength(1);
      await http().post(`${API}/invoices/${inv.id}/send`).set(auth(adminToken)).send({}).expect(200);
      await http().patch(`${API}/invoices/${inv.id}`).set(auth(adminToken)).send({ items: [line()] }).expect(409);
      const notes = await http().patch(`${API}/invoices/${inv.id}`).set(auth(adminToken)).send({ notes: 'Thanks' }).expect(200);
      expect(notes.body.notes).toBe('Thanks');
      await http().delete(`${API}/invoices/${inv.id}`).set(auth(adminToken)).expect(409);
    });
  });

  // ---------------------------------------------------------------------------
  describe('invoices: send, payments, overdue, void', () => {
    let invId: string;
    let invTotal: string;

    it('draft -> sent queues an email to the client', async () => {
      const inv = await createInvoice({ clientId: clientX, items: [line({ unitPrice: 10000 })] }); // total 11800
      invId = inv.id;
      invTotal = inv.total;
      expect(invTotal).toBe('11800.00');
      await http().post(`${API}/invoices/${invId}/payments`).set(auth(adminToken)).send({ amount: 100, method: 'upi', paidAt: new Date().toISOString() }).expect(409); // draft
      const sent = await http().post(`${API}/invoices/${invId}/send`).set(auth(adminToken)).send({}).expect(200);
      expect(sent.body.status).toBe('sent');
      expect(sent.body.sentAt).toBeTruthy();
      const msg = await prisma.message.findFirst({ where: { organizationId: orgId, subject: { contains: inv.invoiceNumber }, conversation: { clientId: clientX } } });
      expect(msg).toMatchObject({ direction: 'outbound', channel: 'email', toAddress: `x-${RUN}@e2e.test` });
      // re-sending is allowed and keeps the status
      const again = await http().post(`${API}/invoices/${invId}/send`).set(auth(adminToken)).send({ to: 'someone@e2e.test' }).expect(200);
      expect(again.body.status).toBe('sent');
    });

    it('partial payment with TDS -> partially_paid; overpay -> 400; remainder -> paid', async () => {
      const first = await http()
        .post(`${API}/invoices/${invId}/payments`)
        .set(auth(adminToken))
        .send({ amount: 4000, tdsAmount: 1000, method: 'bank_transfer', reference: 'UTR123', paidAt: '2026-11-02T10:00:00Z' })
        .expect(201);
      expect(first.body).toMatchObject({ amount: '4000.00', tdsAmount: '1000.00', method: 'bank_transfer', reference: 'UTR123', invoiceId: invId, clientId: clientX });
      let inv = (await http().get(`${API}/invoices/${invId}`).set(auth(adminToken)).expect(200)).body;
      expect(inv).toMatchObject({ status: 'partially_paid', amountPaid: '5000.00', balanceDue: '6800.00', paidAt: null });

      await http().post(`${API}/invoices/${invId}/payments`).set(auth(adminToken)).send({ amount: 6800.01, method: 'upi' }).expect(400);
      await http().post(`${API}/invoices/${invId}/payments`).set(auth(adminToken)).send({ amount: 0, method: 'upi' }).expect(400);
      await http().post(`${API}/invoices/${invId}/payments`).set(auth(adminToken)).send({ amount: 10, method: 'bitcoin' }).expect(400);
      await http().post(`${API}/invoices/${invId}/void`).set(auth(adminToken)).expect(409); // has payments

      await http().post(`${API}/invoices/${invId}/payments`).set(auth(adminToken)).send({ amount: '6800.00', method: 'upi', paidAt: '2026-11-03T08:00:00Z' }).expect(201);
      inv = (await http().get(`${API}/invoices/${invId}`).set(auth(adminToken)).expect(200)).body;
      expect(inv).toMatchObject({ status: 'paid', amountPaid: '11800.00', balanceDue: '0.00' });
      expect(inv.paidAt).toBe('2026-11-03T08:00:00.000Z');
      expect(inv.payments).toHaveLength(2);
      await http().post(`${API}/invoices/${invId}/payments`).set(auth(adminToken)).send({ amount: 1, method: 'upi' }).expect(409);

      const list = await http().get(`${API}/invoices/${invId}/payments`).query({ sort: '-paidAt' }).set(auth(adminToken)).expect(200);
      expect(list.body.meta.total).toBe(2);
      expect(list.body.data[0]).toMatchObject({ amount: '6800.00' });
      expect(await prisma.auditLog.count({ where: { entityType: 'payment', action: 'create', organizationId: orgId, entityId: list.body.data[0].id } })).toBe(1);
    });

    it('concurrent payments cannot over-collect', async () => {
      const inv = await createInvoice({ clientId: clientX, items: [line({ unitPrice: 1000 })] }); // 1180
      await http().post(`${API}/invoices/${inv.id}/send`).set(auth(adminToken)).send({}).expect(200);
      const res = await Promise.all(
        [0, 1, 2].map(() => http().post(`${API}/invoices/${inv.id}/payments`).set(auth(adminToken)).send({ amount: 1000, method: 'upi' })),
      );
      expect(res.filter((r) => r.status === 201)).toHaveLength(1);
      const after = (await http().get(`${API}/invoices/${inv.id}`).set(auth(adminToken))).body;
      expect(after).toMatchObject({ status: 'partially_paid', amountPaid: '1000.00', balanceDue: '180.00' });
    });

    it('overdue job marks past-due invoices, emits invoice.overdue, and the overdue filter finds them', async () => {
      const inv = await createInvoice({ clientId: clientX, issueDate: '2026-01-05T00:00:00Z', dueDate: '2026-01-20T00:00:00Z', items: [line({ unitPrice: 500 })] });
      await http().post(`${API}/invoices/${inv.id}/send`).set(auth(adminToken)).send({}).expect(200);
      const events: { invoiceId: string }[] = [];
      const emitter = app.get(EventEmitter2);
      const listener = (e: { invoiceId: string }) => events.push(e);
      emitter.on('invoice.overdue', listener);
      const flipped = await app.get(InvoicesService).markOverdue(new Date());
      emitter.off('invoice.overdue', listener);
      expect(flipped).toBeGreaterThanOrEqual(1);
      expect(events.map((e) => e.invoiceId)).toContain(inv.id);
      expect((await http().get(`${API}/invoices/${inv.id}`).set(auth(adminToken))).body.status).toBe('overdue');
      // idempotent
      expect(await app.get(InvoicesService).markOverdue(new Date())).toBe(0);

      const overdue = await http().get(`${API}/invoices`).query({ overdue: 'true', clientId: clientX }).set(auth(adminToken)).expect(200);
      expect(overdue.body.data.map((i: { id: string }) => i.id)).toContain(inv.id);
      expect(overdue.body.data.every((i: { status: string }) => ['sent', 'partially_paid', 'overdue'].includes(i.status))).toBe(true);

      // overdue invoices can still be paid
      await http().post(`${API}/invoices/${inv.id}/payments`).set(auth(adminToken)).send({ amount: 590, method: 'cash' }).expect(201);
      expect((await http().get(`${API}/invoices/${inv.id}`).set(auth(adminToken))).body.status).toBe('paid');
    });

    it('list filters: status, clientId, date range, search, sort, pagination', async () => {
      const byClient = await http().get(`${API}/invoices`).query({ clientId: clientY, pageSize: 100 }).set(auth(adminToken)).expect(200);
      expect(byClient.body.data.length).toBeGreaterThan(0);
      expect(byClient.body.data.every((i: { clientId: string }) => i.clientId === clientY)).toBe(true);

      const paid = await http().get(`${API}/invoices`).query({ status: 'paid', clientId: clientX }).set(auth(adminToken)).expect(200);
      expect(paid.body.data.every((i: { status: string }) => i.status === 'paid')).toBe(true);

      const range = await http().get(`${API}/invoices`).query({ clientId: clientX, issueFrom: '2027-04-01T00:00:00Z', issueTo: '2027-04-30T00:00:00Z' }).set(auth(adminToken)).expect(200);
      expect(range.body.meta.total).toBe(2);
      expect(range.body.data.map((i: { invoiceNumber: string }) => i.invoiceNumber).sort()).toEqual(['LT/2027-28/0001', 'LT/2027-28/0002']);

      const search = await http().get(`${API}/invoices`).query({ q: 'LT/2027-28/0002' }).set(auth(adminToken)).expect(200);
      expect(search.body.data).toHaveLength(1);

      const page = await http().get(`${API}/invoices`).query({ page: 1, pageSize: 2, sort: '-total' }).set(auth(adminToken)).expect(200);
      expect(page.body.data).toHaveLength(2);
      expect(page.body.meta).toMatchObject({ page: 1, pageSize: 2 });
      expect(Number(page.body.data[0].total)).toBeGreaterThanOrEqual(Number(page.body.data[1].total));
      await http().get(`${API}/invoices`).query({ sort: 'passwordHash' }).set(auth(adminToken)).expect(400);
      await http().get(`${API}/invoices`).query({ status: 'bogus' }).set(auth(adminToken)).expect(400);
    });

    it('void + delete a draft/unpaid invoice', async () => {
      const inv = await createInvoice({ clientId: clientX, items: [line()] });
      const voided = await http().post(`${API}/invoices/${inv.id}/void`).set(auth(adminToken)).expect(200);
      expect(voided.body).toMatchObject({ status: 'void', balanceDue: '0.00' });
      expect(voided.body.voidedAt).toBeTruthy();
      await http().post(`${API}/invoices/${inv.id}/send`).set(auth(adminToken)).send({}).expect(409);
      await http().delete(`${API}/invoices/${inv.id}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/invoices/${inv.id}`).set(auth(adminToken)).expect(404);
      const row = await prisma.invoice.findUnique({ where: { id: inv.id } });
      expect(row?.deletedAt).not.toBeNull(); // soft delete
    });

    it('is staff-only: portal users get 403 on /invoices', async () => {
      await http().get(`${API}/invoices`).set(auth(portalX)).expect(403);
      await http().get(`${API}/invoices/${invId}`).set(auth(portalX)).expect(403);
      await http().post(`${API}/invoices`).set(auth(portalX)).send({ clientId: clientX, items: [line()] }).expect(403);
    });
  });

  // ---------------------------------------------------------------------------
  describe('recurring invoices', () => {
    it('CRUD + processor generates invoices on schedule and advances nextRunAt', async () => {
      const start = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
      const created = await http()
        .post(`${API}/recurring-invoices`)
        .set(auth(adminToken))
        .send({ clientId: clientX, title: `E2E retainer ${RUN}`, frequency: 'monthly', startDate: start, dueInDays: 10, items: [line({ description: 'SEO retainer', unitPrice: 45000 })] })
        .expect(201);
      const rid = created.body.id as string;
      ids.recurring.push(rid);
      expect(created.body).toMatchObject({ status: 'active', subtotal: '45000.00', taxTotal: '8100.00', total: '53100.00', isInterState: false, nextRunAt: start });

      await http().post(`${API}/recurring-invoices`).set(auth(adminToken)).send({ clientId: clientX, title: 'bad', frequency: 'daily', startDate: start, items: [line()] }).expect(400);

      const generated = await app.get(RecurringInvoicesService).processDue(new Date());
      expect(generated).toBeGreaterThanOrEqual(1);
      const invoices = await prisma.invoice.findMany({ where: { recurringInvoiceId: rid } });
      expect(invoices).toHaveLength(1);
      expect(invoices[0]).toMatchObject({ clientId: clientX, status: 'draft' });
      expect(invoices[0]!.total.toFixed(2)).toBe('53100.00');
      expect(invoices[0]!.invoiceNumber).toMatch(new RegExp(`^LT/${fy}/\\d{4}$`));
      expect(invoices[0]!.dueDate.getTime() - invoices[0]!.issueDate.getTime()).toBe(10 * 24 * 60 * 60 * 1000);

      const after = (await http().get(`${API}/recurring-invoices/${rid}`).set(auth(adminToken)).expect(200)).body;
      expect(new Date(after.nextRunAt).getTime()).toBeGreaterThan(Date.now());
      expect(after.lastRunAt).toBeTruthy();
      // not due any more -> nothing more is generated
      await app.get(RecurringInvoicesService).processDue(new Date());
      expect(await prisma.invoice.count({ where: { recurringInvoiceId: rid } })).toBe(1);

      const run = await http().post(`${API}/recurring-invoices/${rid}/run`).set(auth(adminToken)).expect(200);
      expect(run.body).toMatchObject({ recurringInvoiceId: rid, total: '53100.00' });

      // pause stops the processor
      await http().patch(`${API}/recurring-invoices/${rid}`).set(auth(adminToken)).send({ status: 'paused' }).expect(200);
      await prisma.recurringInvoice.update({ where: { id: rid }, data: { nextRunAt: new Date(Date.now() - 1000) } });
      await app.get(RecurringInvoicesService).processDue(new Date());
      expect(await prisma.invoice.count({ where: { recurringInvoiceId: rid } })).toBe(2);

      const list = await http().get(`${API}/recurring-invoices`).query({ status: 'paused', clientId: clientX }).set(auth(adminToken)).expect(200);
      expect(list.body.data.map((r: { id: string }) => r.id)).toContain(rid);

      await http().delete(`${API}/recurring-invoices/${rid}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/recurring-invoices/${rid}`).set(auth(adminToken)).expect(404);
      await http().get(`${API}/recurring-invoices`).set(auth(portalX)).expect(403);
    });

    it('ends the schedule once endDate is passed', async () => {
      const start = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const end = new Date(Date.now() + 60 * 60 * 1000);
      const created = await http()
        .post(`${API}/recurring-invoices`)
        .set(auth(adminToken))
        .send({ clientId: clientY, title: `E2E ending ${RUN}`, frequency: 'weekly', startDate: start.toISOString(), endDate: end.toISOString(), items: [line()] })
        .expect(201);
      ids.recurring.push(created.body.id);
      expect(created.body.isInterState).toBe(true);
      await http().post(`${API}/recurring-invoices/${created.body.id}/run`).set(auth(adminToken)).expect(200);
      const ended = (await http().get(`${API}/recurring-invoices/${created.body.id}`).set(auth(adminToken))).body;
      expect(ended.status).toBe('ended');
      await http().post(`${API}/recurring-invoices/${created.body.id}/run`).set(auth(adminToken)).expect(409);
    });
  });

  // ---------------------------------------------------------------------------
  describe('client portal', () => {
    let draftX: string;
    let sentX: string;
    let sentY: string;

    beforeAll(async () => {
      draftX = (await createInvoice({ clientId: clientX, items: [line({ description: 'Draft X' })] })).id;
      sentX = (await createInvoice({ clientId: clientX, items: [line({ description: 'Sent X' })] })).id;
      sentY = (await createInvoice({ clientId: clientY, items: [line({ description: 'Sent Y' })] })).id;
      await http().post(`${API}/invoices/${sentX}/send`).set(auth(adminToken)).send({}).expect(200);
      await http().post(`${API}/invoices/${sentY}/send`).set(auth(adminToken)).send({}).expect(200);
      void draftX;
    });

    it('staff users get 403 on every portal endpoint', async () => {
      for (const path of ['me', 'projects', 'invoices', 'files', 'approvals']) {
        await http().get(`${API}/portal/${path}`).set(auth(adminToken)).expect(403);
      }
      await http().get(`${API}/portal/invoices/${sentX}`).set(auth(adminToken)).expect(403);
      await http().post(`${API}/portal/approvals/${milestoneX}`).set(auth(adminToken)).send({ decision: 'approved' }).expect(403);
      await http().get(`${API}/portal/me`).expect(401);
    });

    it('GET /portal/me returns the user and their client only', async () => {
      const me = await http().get(`${API}/portal/me`).set(auth(portalX)).expect(200);
      expect(me.body).toMatchObject({ name: 'Portal Person', client: { id: clientX }, organization: { name: 'Logisaar Technology' } });
      expect(me.body.client).not.toHaveProperty('healthScore');
      const meY = await http().get(`${API}/portal/me`).set(auth(portalY)).expect(200);
      expect(meY.body.client.id).toBe(clientY);
    });

    it('projects: only own client-visible projects, with progress and milestones', async () => {
      const res = await http().get(`${API}/portal/projects`).set(auth(portalX)).expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0]).toMatchObject({ id: projectX, clientId: clientX, progressPercent: 40, status: 'in_progress' });
      expect(res.body.data[0].milestones).toHaveLength(2);
      expect(res.body.data[0].milestones.map((m: { id: string }) => m.id)).toContain(milestoneX);
      expect(JSON.stringify(res.body)).not.toContain(projectY);
    });

    it('invoices: own non-draft invoices only; cross-client access is a 404', async () => {
      const list = await http().get(`${API}/portal/invoices`).query({ pageSize: 100 }).set(auth(portalX)).expect(200);
      const idsSeen = list.body.data.map((i: { id: string }) => i.id);
      expect(idsSeen).toContain(sentX);
      expect(idsSeen).not.toContain(draftX);
      expect(idsSeen).not.toContain(sentY);
      expect(list.body.data.every((i: { clientId: string; status: string }) => i.clientId === clientX && !['draft', 'void'].includes(i.status))).toBe(true);

      const one = await http().get(`${API}/portal/invoices/${sentX}`).set(auth(portalX)).expect(200);
      expect(one.body).toMatchObject({ id: sentX, status: 'sent' });
      expect(one.body.items).toHaveLength(1);
      await http().get(`${API}/portal/invoices/${sentY}`).set(auth(portalX)).expect(404);
      await http().get(`${API}/portal/invoices/${draftX}`).set(auth(portalX)).expect(404);
      await http().get(`${API}/portal/invoices/${sentX}`).set(auth(portalY)).expect(404);
    });

    it('files: client-visible files of own client and projects only', async () => {
      const res = await http().get(`${API}/portal/files`).query({ sort: 'originalName' }).set(auth(portalX)).expect(200);
      const names = res.body.data.map((f: { name: string }) => f.name);
      expect(names).toEqual([`x-project-${RUN}.pdf`, `x-visible-${RUN}.pdf`]);
      expect(res.body.data[0]).toMatchObject({ mimeType: 'application/pdf', size: 1234 });
      const y = await http().get(`${API}/portal/files`).set(auth(portalY)).expect(200);
      expect(y.body.data.map((f: { name: string }) => f.name)).toEqual([`y-visible-${RUN}.pdf`]);
    });

    it('approvals: list own, decide own once, never another client\'s', async () => {
      const list = await http().get(`${API}/portal/approvals`).set(auth(portalX)).expect(200);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0]).toMatchObject({ id: milestoneX, status: 'pending', projectName: `Project X ${RUN}`, title: `Design sign-off X ${RUN}` });

      await http().post(`${API}/portal/approvals/${milestoneY}`).set(auth(portalX)).send({ decision: 'approved' }).expect(404);
      expect((await prisma.milestone.findUniqueOrThrow({ where: { id: milestoneY } })).approvalStatus).toBe('pending');
      await http().post(`${API}/portal/approvals/${milestoneX}`).set(auth(portalX)).send({ decision: 'maybe' }).expect(400);

      const res = await http().post(`${API}/portal/approvals/${milestoneX}`).set(auth(portalX)).send({ decision: 'approved', comment: 'Looks great' }).expect(200);
      expect(res.body).toMatchObject({ id: milestoneX, status: 'approved' });
      const row = await prisma.milestone.findUniqueOrThrow({ where: { id: milestoneX } });
      expect(row.approvalStatus).toBe('approved');
      expect(row.approvedAt).not.toBeNull();
      expect(await prisma.activityLog.count({ where: { entityId: milestoneX, action: 'milestone.approval_approved' } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { entityId: milestoneX, action: 'milestone.approval_approved' } })).toBe(1);
      await http().post(`${API}/portal/approvals/${milestoneX}`).set(auth(portalX)).send({ decision: 'rejected' }).expect(409);

      const done = await http().get(`${API}/portal/approvals`).query({ status: 'approved' }).set(auth(portalX)).expect(200);
      expect(done.body.data.map((a: { id: string }) => a.id)).toEqual([milestoneX]);

      const rej = await http().post(`${API}/portal/approvals/${milestoneY}`).set(auth(portalY)).send({ decision: 'rejected', comment: 'Needs work' }).expect(200);
      expect(rej.body.status).toBe('rejected');
      expect((await prisma.milestone.findUniqueOrThrow({ where: { id: milestoneY } })).approvalStatus).toBe('changes_requested');
    });

    it('portal users cannot reach staff finance/settings endpoints', async () => {
      await http().get(`${API}/taxes`).set(auth(portalX)).expect(403);
      await http().get(`${API}/recurring-invoices`).set(auth(portalX)).expect(403);
      await http().get(`${API}/settings/organization`).set(auth(portalX)).expect(403);
    });

    it('disabling portal access for a client locks its users out', async () => {
      await prisma.client.update({ where: { id: clientY }, data: { portalEnabled: false } });
      await http().get(`${API}/portal/projects`).set(auth(portalY)).expect(403);
      await prisma.client.update({ where: { id: clientY }, data: { portalEnabled: true } });
      await http().get(`${API}/portal/projects`).set(auth(portalY)).expect(200);
    });
  });
});
