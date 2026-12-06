import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);

/** Deals kanban/forecast, service packages, proposal builder, share link, e-accept (real Postgres, no Redis). */
describe('Deals + proposals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let orgId: string;

  const ids = {
    clients: [] as string[],
    services: [] as string[],
    templates: [] as string[],
    packages: [] as string[],
    deals: [] as string[],
    proposals: [] as string[],
    projects: [] as string[],
    invoices: [] as string[],
  };
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  let clientIntra: string; // Odisha (21) = org state -> CGST + SGST
  let clientInter: string; // Karnataka (29) -> IGST
  let serviceId: string;
  let packageId: string;
  let dealId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    token = ((await http().post(`${API}/auth/login`).send({ email: 'admin@logisaar.in', password: 'Admin@123' }).expect(200)).body as { accessToken: string }).accessToken;
    const org = await prisma.organization.findFirstOrThrow({ where: { slug: 'logisaar' } });
    orgId = org.id;
    expect(org.stateCode).toBe('21');
    const O = { organizationId: orgId };

    clientIntra = (await prisma.client.create({ data: { ...O, name: `E2E DP Intra ${RUN}`, stateCode: '21', gstin: '21AAAAA0000A1Z5' } })).id;
    clientInter = (await prisma.client.create({ data: { ...O, name: `E2E DP Inter ${RUN}`, stateCode: '29', gstin: '29AAAAA0000A1Z5' } })).id;
    ids.clients.push(clientIntra, clientInter);

    serviceId = (await prisma.service.create({ data: { ...O, name: `E2E DP Service ${RUN}`, type: 'website', sacCode: '998314' } })).id;
    ids.services.push(serviceId);
    const tmpl = await prisma.projectTemplate.create({
      data: {
        ...O,
        serviceId,
        name: `E2E DP Template ${RUN}`,
        durationDays: 30,
        milestones: [{ name: 'Design', offsetDays: 7 }],
        templateTasks: { create: [{ ...O, title: 'Wireframes', dueOffsetDays: 3, milestoneName: 'Design', position: 0 }, { ...O, title: 'Build', dueOffsetDays: 20, position: 1 }] },
      },
    });
    ids.templates.push(tmpl.id);
  });

  afterAll(async () => {
    if (prisma) {
      const proposals = await prisma.proposal.findMany({ where: { id: { in: ids.proposals } }, select: { acceptedProjectId: true, acceptedInvoiceId: true } });
      ids.projects.push(...proposals.map((p) => p.acceptedProjectId).filter((v): v is string => !!v));
      ids.invoices.push(...proposals.map((p) => p.acceptedInvoiceId).filter((v): v is string => !!v));
      await prisma.proposalView.deleteMany({ where: { proposalId: { in: ids.proposals } } });
      await prisma.proposalItem.deleteMany({ where: { proposalId: { in: ids.proposals } } });
      await prisma.proposal.deleteMany({ where: { id: { in: ids.proposals } } });
      await prisma.invoiceItem.deleteMany({ where: { invoiceId: { in: ids.invoices } } });
      await prisma.invoice.deleteMany({ where: { id: { in: ids.invoices } } });
      await prisma.task.deleteMany({ where: { projectId: { in: ids.projects } } });
      await prisma.milestone.deleteMany({ where: { projectId: { in: ids.projects } } });
      await prisma.projectMember.deleteMany({ where: { projectId: { in: ids.projects } } });
      await prisma.project.deleteMany({ where: { id: { in: ids.projects } } });
      await prisma.deal.deleteMany({ where: { id: { in: ids.deals } } });
      await prisma.servicePackage.deleteMany({ where: { id: { in: ids.packages } } });
      await prisma.templateTask.deleteMany({ where: { templateId: { in: ids.templates } } });
      await prisma.projectTemplate.deleteMany({ where: { id: { in: ids.templates } } });
      await prisma.service.deleteMany({ where: { id: { in: ids.services } } });
      await prisma.client.deleteMany({ where: { id: { in: ids.clients } } });
      const all = Object.values(ids).flat();
      await prisma.auditLog.deleteMany({ where: { entityId: { in: all } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: all } } });
      await prisma.notification.deleteMany({ where: { entityId: { in: ids.proposals } } });
      const proposalsDir = path.join(process.cwd(), process.env.UPLOAD_DIR || 'uploads', 'proposals');
      await rm(path.join(proposalsDir, orgId), { recursive: true, force: true }).catch(() => undefined);
      await rmdir(proposalsDir).catch(() => undefined); // only when empty
    }
    await app?.close();
  });

  // ---------------------------------------------------------------------------
  describe('deals', () => {
    it('create -> weightedValueInr, pipeline summary, kanban move with float position', async () => {
      const created = await http().post(`${API}/deals`).set(auth()).send({ title: `E2E DP Deal ${RUN}`, valueInr: '200000', clientId: clientIntra, serviceType: 'website' }).expect(201);
      dealId = created.body.id;
      ids.deals.push(dealId);
      expect(created.body.weightedValueInr).toBe(((200000 * created.body.probability) / 100).toFixed(2));

      const pipeline = await http().get(`${API}/pipelines/${created.body.pipelineId}`).set(auth()).expect(200);
      const target = pipeline.body.stages.find((s: { isWon: boolean; isLost: boolean; probability: number }) => !s.isWon && !s.isLost && s.probability === 50) ?? pipeline.body.stages[1];
      const moved = await http().patch(`${API}/deals/${dealId}/move`).set(auth()).send({ stageId: target.id, position: 1500.5 }).expect(200);
      expect(moved.body).toMatchObject({ stageId: target.id, position: 1500.5, probability: target.probability });
      expect(moved.body.weightedValueInr).toBe(((200000 * target.probability) / 100).toFixed(2));

      const summary = await http().get(`${API}/deals/pipeline-summary`).query({ pipelineId: created.body.pipelineId }).set(auth()).expect(200);
      const col = summary.body.stages.find((s: { stageId: string }) => s.stageId === target.id);
      expect(col.count).toBeGreaterThanOrEqual(1);
      expect(Number(summary.body.weightedForecastInr)).toBeGreaterThanOrEqual(Number(moved.body.weightedValueInr));
      expect(summary.body.stages.length).toBe(pipeline.body.stages.length);
    });
  });

  // ---------------------------------------------------------------------------
  describe('service packages', () => {
    it('CRUD', async () => {
      const created = await http()
        .post(`${API}/service-packages`)
        .set(auth())
        .send({ name: `E2E DP Website Pack ${RUN}`, serviceId, defaultPriceInr: '150000', defaultQty: 1, unit: 'project', gstRate: 18, hsnSac: '998314' })
        .expect(201);
      packageId = created.body.id;
      ids.packages.push(packageId);
      expect(created.body).toMatchObject({ defaultPriceInr: '150000.00', effectiveGstRate: '18.00', service: { id: serviceId } });
      const list = await http().get(`${API}/service-packages`).query({ q: `Pack ${RUN}` }).set(auth()).expect(200);
      expect(list.body.data.map((p: { id: string }) => p.id)).toContain(packageId);
      await http().patch(`${API}/service-packages/${packageId}`).set(auth()).send({ description: 'Design + build' }).expect(200);
      await http().post(`${API}/service-packages`).set(auth()).send({ name: 'x', defaultPriceInr: 'abc' }).expect(400);
    });
  });

  // ---------------------------------------------------------------------------
  describe('proposals', () => {
    let proposalId: string;
    let shareToken: string;

    it('builder: packages + overrides + custom line, intra-state CGST/SGST', async () => {
      const res = await http()
        .post(`${API}/proposals/build`)
        .set(auth())
        .send({
          title: `E2E DP Proposal ${RUN}`,
          dealId,
          packages: [{ servicePackageId: packageId, unitPrice: '100000', discount: '10000' }],
          customItems: [{ description: 'Hosting (1 yr)', unitPrice: '12000', taxRate: 18, hsnSac: '998315' }],
          terms: '50% advance',
        })
        .expect(201);
      proposalId = res.body.id;
      ids.proposals.push(proposalId);
      expect(res.body.clientId).toBe(clientIntra); // inherited from the deal
      expect(res.body.items[0]).toMatchObject({ servicePackageId: packageId, serviceId, unit: 'project', hsnSac: '998314', amount: '90000.00' });
      expect(res.body).toMatchObject({ subtotal: '112000.00', discountTotal: '10000.00', cgstTotal: '9180.00', sgstTotal: '9180.00', igstTotal: '0.00', total: '120360.00', isInterState: false, status: 'draft', shareToken: null });
    });

    it('inter-state client -> IGST', async () => {
      const res = await http()
        .post(`${API}/proposals`)
        .set(auth())
        .send({ title: `E2E DP Inter ${RUN}`, clientId: clientInter, items: [{ servicePackageId: packageId }] })
        .expect(201);
      ids.proposals.push(res.body.id);
      expect(res.body).toMatchObject({ isInterState: true, igstTotal: '27000.00', cgstTotal: '0.00', total: '177000.00', placeOfSupply: '29-Karnataka' });
    });

    it('send -> shareToken + public URL; PDF export', async () => {
      const sent = await http().post(`${API}/proposals/${proposalId}/send`).set(auth()).expect(200);
      expect(sent.body.status).toBe('sent');
      shareToken = sent.body.shareToken;
      expect(shareToken).toMatch(/^[\w-]{32}$/);
      expect(sent.body.publicUrl).toMatch(new RegExp(`/p/${shareToken}$`));
      const again = await http().post(`${API}/proposals/${proposalId}/send`).set(auth()).expect(200);
      expect(again.body.shareToken).toBe(shareToken);

      const pdf = await http().get(`${API}/proposals/${proposalId}/pdf`).set(auth()).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
      expect(pdf.status).toBe(200);
      expect(pdf.headers['content-type']).toContain('application/pdf');
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('public view (no auth): counts views, sent -> viewed, hides internal data', async () => {
      const first = await http().get(`${API}/public/proposals/${shareToken}`).set('User-Agent', 'e2e-browser').expect(200);
      expect(first.body).toMatchObject({ status: 'viewed', canRespond: true, total: '120360.00' });
      expect(first.body).not.toHaveProperty('notes');
      expect(first.body).not.toHaveProperty('createdBy');
      await http().get(`${API}/public/proposals/${shareToken}`).expect(200);
      const detail = await http().get(`${API}/proposals/${proposalId}`).set(auth()).expect(200);
      expect(detail.body.shareViewCount).toBe(2);
      expect(detail.body.status).toBe('viewed');
      const views = await http().get(`${API}/proposals/${proposalId}/views`).set(auth()).expect(200);
      expect(views.body).toHaveLength(2);
      expect(views.body.some((v: { userAgent: string }) => v.userAgent === 'e2e-browser')).toBe(true);
      await http().get(`${API}/public/proposals/not-a-real-token`).expect(404);
      await http().get(`${API}/public/proposals/${shareToken}/pdf`).expect(200).expect('content-type', /application\/pdf/);
    });

    it('public accept: project (from template) + first invoice + deal won, in one transaction', async () => {
      await http().post(`${API}/public/proposals/${shareToken}/accept`).send({ name: 'A', email: 'bad' }).expect(400);
      const res = await http().post(`${API}/public/proposals/${shareToken}/accept`).send({ name: 'Dr. Priya Mishra', email: 'Priya@Example.in' }).expect(200);
      expect(res.body.proposal).toMatchObject({ status: 'accepted', acceptedByName: 'Dr. Priya Mishra', canRespond: false });
      expect(res.body.dealId).toBe(dealId);
      const { projectId, invoiceId } = res.body as { projectId: string; invoiceId: string };
      ids.projects.push(projectId);
      ids.invoices.push(invoiceId);

      const proposal = await prisma.proposal.findUniqueOrThrow({ where: { id: proposalId } });
      expect(proposal).toMatchObject({ status: 'accepted', acceptedByEmail: 'priya@example.in', acceptedProjectId: projectId, acceptedInvoiceId: invoiceId });
      expect(proposal.acceptedIp).toBeTruthy();
      expect(proposal.acceptedAt).toBeInstanceOf(Date);

      const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, include: { tasks: true, milestones: true } });
      expect(project).toMatchObject({ clientId: clientIntra, serviceId, templateId: ids.templates[0] });
      expect(project.tasks.map((t) => t.title).sort()).toEqual(['Build', 'Wireframes']);
      expect(project.milestones.map((m) => m.name)).toEqual(['Design']);

      const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { items: true } });
      expect(invoice).toMatchObject({ clientId: clientIntra, projectId, status: 'draft', isInterState: false });
      expect(invoice.total.toFixed(2)).toBe('120360.00');
      expect(invoice.cgstTotal.toFixed(2)).toBe('9180.00');
      expect(invoice.items).toHaveLength(2);

      const deal = await http().get(`${API}/deals/${dealId}`).set(auth()).expect(200);
      expect(deal.body).toMatchObject({ status: 'won', probability: 100 });
      expect(deal.body.stage.isWon).toBe(true);

      await http().post(`${API}/public/proposals/${shareToken}/accept`).send({ name: 'Dr. Priya Mishra', email: 'priya@example.in' }).expect(409);
      await http().patch(`${API}/proposals/${proposalId}`).set(auth()).send({ items: [] }).expect(409);
    });

    it('public reject (request changes) with a reason', async () => {
      const created = await http().post(`${API}/proposals`).set(auth()).send({ title: `E2E DP Reject ${RUN}`, clientId: clientInter, items: [{ description: 'SEO', unitPrice: '30000' }] }).expect(201);
      ids.proposals.push(created.body.id);
      const sent = await http().post(`${API}/proposals/${created.body.id}/send`).set(auth()).expect(200);
      const rejected = await http().post(`${API}/public/proposals/${sent.body.shareToken}/reject`).send({ reason: 'Please add local SEO' }).expect(200);
      expect(rejected.body.status).toBe('rejected');
      const detail = await http().get(`${API}/proposals/${created.body.id}`).set(auth()).expect(200);
      expect(detail.body.rejectionReason).toBe('Please add local SEO');
      await http().post(`${API}/public/proposals/${sent.body.shareToken}/accept`).send({ name: 'Someone', email: 's@x.in' }).expect(409);
    });

    it('draft proposals are not publicly visible', async () => {
      const draft = await prisma.proposal.findFirstOrThrow({ where: { id: ids.proposals[1] } });
      await prisma.proposal.update({ where: { id: draft.id }, data: { publicToken: `draft-${RUN}` } });
      await http().get(`${API}/public/proposals/draft-${RUN}`).expect(404);
    });
  });
});
