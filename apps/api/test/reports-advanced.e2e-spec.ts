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
 * Analytics reports (funnel, lead-source ROI, revenue by service, utilization, profitability,
 * LTV, retention, SLA) against real Postgres. Fixtures are back-dated into March 2019 so the
 * date-ranged reports see ONLY them and every number can be asserted exactly; seed data is newer.
 */
const FROM = '2019-03-01T00:00:00.000Z';
const TO = '2019-03-31T23:59:59.000Z';
const t = (iso: string) => new Date(`2019-${iso}Z`);

describe('Reports analytics (e2e, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  let orgId: string;
  const ids = {} as Record<
    'pipeline' | 'sNew' | 'sProposal' | 'sWon' | 'sLost' | 'service' | 'clientA' | 'clientB' | 'project' | 'member' | 'noReports' | 'otherOrg',
    string
  >;

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const get = (path: string, query: Record<string, string | number> = {}) =>
    http().get(`${API}/reports/${path}`).query(query).set(auth(adminToken));
  const login = async (email: string, password: string, organizationSlug?: string): Promise<string> =>
    (await http().post(`${API}/auth/login`).send({ email, password, organizationSlug }).expect(200)).body.accessToken;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    adminToken = await login('admin@logisaar.in', 'Admin@123', 'logisaar');
    const admin = await prisma.user.findFirstOrThrow({ where: { email: 'admin@logisaar.in', organization: { slug: 'logisaar' } }, select: { organizationId: true } });
    orgId = admin.organizationId;
    const O = { organizationId: orgId };

    const memberRole = await prisma.role.findFirstOrThrow({ where: { ...O, name: 'member' } });
    const devRole = await prisma.role.findFirstOrThrow({ where: { ...O, name: 'developer' } });
    const passwordHash = await bcrypt.hash('Report@1234', 10);
    ids.member = (await prisma.user.create({ data: { ...O, roleId: memberRole.id, email: `e2e-util-${RUN}@logisaar.in`, name: `Util Member ${RUN}`, passwordHash } })).id;
    ids.noReports = (await prisma.user.create({ data: { ...O, roleId: devRole.id, email: `e2e-dev-${RUN}@logisaar.in`, name: `Dev ${RUN}`, passwordHash } })).id;

    // Pipeline: New -> Proposal -> Won (+ Lost exit).
    ids.pipeline = (await prisma.pipeline.create({ data: { ...O, name: `E2E Analytics ${RUN}` } })).id;
    const stage = async (name: string, position: number, extra: { isWon?: boolean; isLost?: boolean } = {}) =>
      (await prisma.pipelineStage.create({ data: { ...O, pipelineId: ids.pipeline, name, position, ...extra } })).id;
    ids.sNew = await stage('New', 0);
    ids.sProposal = await stage('Proposal', 1);
    ids.sWon = await stage('Won', 2, { isWon: true });
    ids.sLost = await stage('Lost', 3, { isLost: true });

    ids.service = (await prisma.service.create({ data: { ...O, name: `E2E Web Build ${RUN}`, type: 'website' } })).id;
    ids.clientA = (await prisma.client.create({ data: { ...O, name: `E2E Alpha ${RUN}`, status: 'active', createdAt: t('03-02T06:00:00') } })).id;
    ids.clientB = (await prisma.client.create({
      data: { ...O, name: `E2E Beta ${RUN}`, status: 'churned', createdAt: t('02-10T06:00:00'), churnedAt: t('03-20T06:00:00') },
    })).id;

    // Leads: 3 from `event` (won / lost after reaching contacted / new), 1 `referral` (won).
    const lead = (name: string, source: 'event' | 'referral', status: 'new' | 'won' | 'lost', convertedClientId: string | null = null) =>
      prisma.lead.create({ data: { ...O, name: `${name} ${RUN}`, source, status, convertedClientId, createdAt: t('03-05T06:00:00') } });
    const l1 = await lead('E2E L1', 'event', 'won', ids.clientA);
    const l2 = await lead('E2E L2', 'event', 'lost');
    await lead('E2E L3', 'event', 'new');
    const l4 = await lead('E2E L4', 'referral', 'won', ids.clientB);
    await prisma.leadActivity.createMany({
      data: [
        { ...O, leadId: l2.id, type: 'status_change', title: 'new -> contacted', metadata: { from: 'new', to: 'contacted' } },
        { ...O, leadId: l2.id, type: 'status_change', title: 'contacted -> lost', metadata: { from: 'contacted', to: 'lost' } },
      ],
    });

    const deal = (title: string, stageId: string, status: 'open' | 'won' | 'lost', valueInr: number, extra: Record<string, unknown> = {}) =>
      prisma.deal.create({ data: { ...O, pipelineId: ids.pipeline, stageId, title: `${title} ${RUN}`, status, valueInr, createdAt: t('03-06T06:00:00'), ...extra } });
    await deal('E2E D1', ids.sWon, 'won', 100000, { leadId: l1.id, clientId: ids.clientA, serviceType: 'website', wonAt: t('03-10T06:00:00') });
    await deal('E2E D2', ids.sWon, 'won', 50000, { leadId: l4.id, clientId: ids.clientB, serviceType: 'seo', wonAt: t('03-12T06:00:00') });
    await deal('E2E D3', ids.sProposal, 'open', 20000);
    await deal('E2E D4', ids.sLost, 'lost', 10000, { lostAt: t('03-14T06:00:00') });

    ids.project = (await prisma.project.create({
      data: { ...O, clientId: ids.clientA, serviceId: ids.service, name: `E2E Project ${RUN}`, code: `E2E-${RUN}`, status: 'in_progress', budget: 200000 },
    })).id;
    await prisma.projectMember.create({ data: { ...O, projectId: ids.project, userId: ids.member } });

    // Invoices: A (project, paid, service line) + B (sent, no service). Draft is not revenue.
    const invoice = (n: number, clientId: string, status: 'paid' | 'sent' | 'draft', taxable: number, amountPaid: number, serviceId: string | null, projectId: string | null) =>
      prisma.invoice.create({
        data: {
          ...O,
          invoiceNumber: `E2E-${RUN}-${n}`,
          clientId,
          projectId,
          status,
          issueDate: t('03-15T06:00:00'),
          dueDate: t('03-30T06:00:00'),
          subtotal: taxable,
          taxTotal: taxable * 0.18,
          total: taxable * 1.18,
          amountPaid,
          balanceDue: taxable * 1.18 - amountPaid,
          items: { create: [{ ...O, description: 'Line', serviceId, unitPrice: taxable, taxableAmount: taxable, total: taxable * 1.18 }] },
        },
      });
    await invoice(1, ids.clientA, 'paid', 100000, 118000, ids.service, ids.project);
    await invoice(2, ids.clientB, 'sent', 50000, 0, null, null);
    await invoice(3, ids.clientA, 'draft', 10000, 0, ids.service, ids.project);

    const task = (title: string, status: 'done' | 'todo' | 'in_progress', extra: Record<string, unknown>) =>
      prisma.task.create({ data: { ...O, projectId: ids.project, assigneeId: ids.member, title: `${title} ${RUN}`, status, ...extra } });
    await task('E2E T1', 'done', { dueDate: t('03-10T12:00:00'), completedAt: t('03-09T12:00:00') }); // on time
    await task('E2E T2', 'done', { dueDate: t('03-10T12:00:00'), completedAt: t('03-12T12:00:00') }); // late
    await task('E2E T3', 'todo', { dueDate: t('03-20T12:00:00'), estimateHours: 4 }); // overdue
    await task('E2E T4', 'in_progress', { estimateHours: 2.5 });
    await prisma.timeEntry.createMany({
      data: [
        { ...O, userId: ids.member, projectId: ids.project, startedAt: t('03-11T05:00:00'), minutes: 600, billable: true, hourlyRate: 1500 },
        { ...O, userId: ids.member, projectId: ids.project, startedAt: t('03-12T05:00:00'), minutes: 120, billable: false },
      ],
    });

    // Conversations: email answered in 45 min; WhatsApp answered in 15 min and closed after 3h.
    const k1 = await prisma.conversation.create({ data: { ...O, channel: 'email', status: 'open', assigneeId: ids.member, createdAt: t('03-10T10:00:00'), lastMessageAt: t('03-10T10:45:00') } });
    const k2 = await prisma.conversation.create({ data: { ...O, channel: 'whatsapp', status: 'closed', createdAt: t('03-11T09:00:00'), lastMessageAt: t('03-11T12:00:00') } });
    const msg = (conversationId: string, channel: 'email' | 'whatsapp', direction: 'inbound' | 'outbound', iso: string) => ({
      ...O, conversationId, channel, direction, status: direction === 'inbound' ? ('received' as const) : ('sent' as const), sentAt: t(iso), createdAt: t(iso),
    });
    await prisma.message.createMany({
      data: [
        msg(k1.id, 'email', 'inbound', '03-10T10:00:00'),
        msg(k1.id, 'email', 'outbound', '03-10T10:45:00'),
        msg(k2.id, 'whatsapp', 'inbound', '03-11T09:00:00'),
        msg(k2.id, 'whatsapp', 'outbound', '03-11T09:15:00'),
        msg(k2.id, 'whatsapp', 'outbound', '03-11T12:00:00'),
      ],
    });
  });

  afterAll(async () => {
    if (prisma && orgId) {
      const O = { organizationId: orgId };
      const users = [ids.member, ids.noReports].filter(Boolean);
      const conversations = (await prisma.conversation.findMany({ where: { ...O, createdAt: { gte: new Date(FROM), lte: new Date(TO) } }, select: { id: true } })).map((c) => c.id);
      await prisma.message.deleteMany({ where: { conversationId: { in: conversations } } });
      await prisma.conversation.deleteMany({ where: { id: { in: conversations } } });
      await prisma.timeEntry.deleteMany({ where: { userId: { in: users } } });
      await prisma.task.deleteMany({ where: { projectId: ids.project } });
      await prisma.projectMember.deleteMany({ where: { projectId: ids.project } });
      await prisma.invoice.deleteMany({ where: { ...O, invoiceNumber: { startsWith: `E2E-${RUN}-` } } });
      await prisma.project.deleteMany({ where: { id: ids.project } });
      await prisma.deal.deleteMany({ where: { pipelineId: ids.pipeline } });
      const leadWhere = { ...O, name: { endsWith: ` ${RUN}` }, createdAt: { lte: new Date(TO) } };
      await prisma.leadActivity.deleteMany({ where: { lead: leadWhere } });
      await prisma.lead.deleteMany({ where: leadWhere });
      await prisma.client.deleteMany({ where: { id: { in: [ids.clientA, ids.clientB].filter(Boolean) } } });
      await prisma.pipelineStage.deleteMany({ where: { pipelineId: ids.pipeline } });
      await prisma.pipeline.deleteMany({ where: { id: ids.pipeline } });
      await prisma.service.deleteMany({ where: { id: ids.service } });
      await prisma.userSession.deleteMany({ where: { userId: { in: users } } });
      await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
      if (ids.otherOrg) await prisma.organization.delete({ where: { id: ids.otherOrg } });
    }
    await app.close();
  });

  it('GET /reports/sales-funnel: lead funnel and deal funnel by stage', async () => {
    const res = await get('sales-funnel', { from: FROM, to: TO }).expect(200);
    expect(res.body.range).toEqual({ from: FROM, to: TO });
    expect(res.body.totals).toEqual({ created: 4, won: 2, lost: 1, open: 1, overallConversionPercent: 50 });
    const stages = Object.fromEntries((res.body.stages as { stage: string }[]).map((s) => [s.stage, s]));
    expect(stages.new).toMatchObject({ reached: 4, current: 1 });
    // 2 won + the lost lead that reached `contacted` before being lost.
    expect(stages.contacted).toMatchObject({ reached: 3, conversionFromPreviousPercent: 75, lostAtStage: 1 });
    expect(stages.won).toMatchObject({ reached: 2, current: 2 });

    expect(res.body.deals.totals).toEqual({ created: 4, open: 1, won: 2, lost: 1, winRatePercent: 66.7, createdValueInr: '180000.00', wonValueInr: '150000.00' });
    const mine = res.body.deals.pipelines.find((p: { id: string }) => p.id === ids.pipeline);
    expect(mine.deals).toBe(4);
    expect(mine.stages.map((s: { name: string; reached: number; current: number }) => [s.name, s.reached, s.current])).toEqual([
      ['New', 4, 0],
      ['Proposal', 3, 1],
      ['Won', 2, 2],
    ]);
    expect(mine.stages[1]).toMatchObject({ conversionFromPreviousPercent: 75, currentValueInr: '20000.00' });

    // Source filter narrows both funnels (deals via their originating lead).
    const referral = await get('sales-funnel', { from: FROM, to: TO, source: 'referral' }).expect(200);
    expect(referral.body.totals).toMatchObject({ created: 1, won: 1 });
    expect(referral.body.deals.totals).toMatchObject({ created: 1, won: 1, wonValueInr: '50000.00' });
    await get('sales-funnel', { source: 'carrier_pigeon' }).expect(400);
  });

  it('GET /reports/lead-source-roi: leads, conversion and attributed revenue per source', async () => {
    const res = await get('lead-source-roi', { from: FROM, to: TO }).expect(200);
    expect(res.body.totals).toEqual({
      leads: 4,
      convertedToClient: 2,
      conversionRatePercent: 50,
      wonDealValueInr: '150000.00',
      invoicedRevenueInr: '150000.00',
      collectedRevenueInr: '118000.00',
    });
    expect(res.body.sources).toEqual([
      {
        source: 'event',
        leads: 3,
        convertedToClient: 1,
        won: 1,
        lost: 1,
        conversionRatePercent: 33.3,
        winRatePercent: 50,
        wonDealValueInr: '100000.00',
        invoicedRevenueInr: '100000.00',
        collectedRevenueInr: '118000.00',
        revenuePerLeadInr: '33333.33',
      },
      expect.objectContaining({ source: 'referral', leads: 1, conversionRatePercent: 100, invoicedRevenueInr: '50000.00', collectedRevenueInr: '0.00' }),
    ]);
  });

  it('GET /reports/revenue-by-service: invoice revenue by service/type and won deals by service type', async () => {
    const res = await get('revenue-by-service', { from: FROM, to: TO }).expect(200);
    // The draft invoice is excluded.
    expect(res.body.totals).toEqual({ revenueInr: '150000.00', grossInr: '177000.00', lineItems: 2 });
    expect(res.body.byService).toEqual([
      { serviceId: ids.service, name: `E2E Web Build ${RUN}`, type: 'website', revenueInr: '100000.00', grossInr: '118000.00', lineItems: 1, sharePercent: 66.7 },
      { serviceId: null, name: 'Unassigned', type: null, revenueInr: '50000.00', grossInr: '59000.00', lineItems: 1, sharePercent: 33.3 },
    ]);
    expect(res.body.byType).toEqual([
      { type: 'website', revenueInr: '100000.00', sharePercent: 66.7 },
      { type: 'unassigned', revenueInr: '50000.00', sharePercent: 33.3 },
    ]);
    expect(res.body.wonDealsByServiceType).toEqual([
      { type: 'website', deals: 1, valueInr: '100000.00', sharePercent: 66.7 },
      { type: 'seo', deals: 1, valueInr: '50000.00', sharePercent: 33.3 },
    ]);
  });

  it('GET /reports/utilization: tasks, on-time rate and logged time vs capacity', async () => {
    const res = await get('utilization', { from: FROM, to: TO }).expect(200);
    // March 2019 has 21 weekdays; 40h/week = 8h/day.
    expect(res.body.capacity).toEqual({ hoursPerWeek: 40, workingDays: 21, minutesPerMember: 10080 });
    const me = res.body.members.find((m: { user: { id: string } }) => m.user.id === ids.member);
    expect(me).toMatchObject({
      completed: 2,
      inProgress: 1,
      todo: 1,
      open: 2,
      overdue: 1,
      completionRatePercent: 50,
      completedOnTime: 1,
      completedLate: 1,
      onTimePercent: 50,
      activeProjects: 1,
      openEstimateHours: 6.5,
      loggedMinutes: 720,
      billableMinutes: 600,
      billablePercent: 83.3,
      capacityMinutes: 10080,
      utilizationPercent: 7.1,
    });

    const half = await get('utilization', { from: FROM, to: TO, hoursPerWeek: 10 }).expect(200);
    expect(half.body.members.find((m: { user: { id: string } }) => m.user.id === ids.member)).toMatchObject({ capacityMinutes: 2520, utilizationPercent: 28.6 });
    await get('utilization', { hoursPerWeek: 0 }).expect(400);
  });

  it('GET /reports/project-profitability: invoiced revenue vs estimated cost and margin', async () => {
    const res = await get('project-profitability', { from: FROM, to: TO, hourlyCostInr: 1000 }).expect(200);
    expect(res.body.range).toEqual({ from: FROM, to: TO });
    expect(res.body.assumptions).toEqual({ hourlyCostInr: '1000.00', costBasis: 'logged_hours_x_hourly_cost' });
    const p = res.body.projects.find((x: { id: string }) => x.id === ids.project);
    expect(p).toMatchObject({
      client: { id: ids.clientA, name: `E2E Alpha ${RUN}` },
      budgetInr: '200000.00',
      invoicedInr: '100000.00',
      collectedInr: '118000.00',
      invoiceCount: 1,
      loggedMinutes: 720,
      billableMinutes: 600,
      billableValueInr: '15000.00',
      revenuePerLoggedHourInr: '8333.33',
      budgetInvoicedPercent: 50,
      estimatedCostInr: '12000.00',
      marginInr: '88000.00',
      marginPercent: 88,
      tasks: { total: 4, done: 2 },
    });
    // Only this project has revenue/time in March 2019, so the totals are exactly its numbers.
    expect(res.body.totals).toMatchObject({ invoicedInr: '100000.00', loggedMinutes: 720, estimatedCostInr: '12000.00', marginInr: '88000.00', marginPercent: 88 });

    const lifetime = await get('project-profitability').expect(200);
    expect(lifetime.body.range).toBeNull();
    expect(lifetime.body.assumptions.hourlyCostInr).toBe('500.00');
    expect(lifetime.body.projects.find((x: { id: string }) => x.id === ids.project)).toMatchObject({ estimatedCostInr: '6000.00', marginInr: '94000.00' });
  });

  it('GET /reports/client-ltv: revenue, average deal size and tenure per client', async () => {
    const res = await get('client-ltv', { from: FROM, to: TO }).expect(200);
    expect(res.body.range).toEqual({ from: FROM, to: TO });
    expect(res.body.asOf).toBe(TO);
    // Only clients that existed by `to` are listed: the two fixtures.
    expect(res.body.clients.map((c: { id: string }) => c.id)).toEqual([ids.clientA, ids.clientB]);
    expect(res.body.clients[0]).toMatchObject({ tenureDays: 29, invoicedInr: '100000.00', collectedInr: '118000.00', invoiceCount: 1, wonDeals: 1, avgDealSizeInr: '100000.00' });
    // Churned on 20 Mar: tenure stops there.
    expect(res.body.clients[1]).toMatchObject({ status: 'churned', tenureDays: 38, invoicedInr: '50000.00', wonDeals: 1, avgDealSizeInr: '50000.00' });
    expect(res.body.summary).toEqual({
      clients: 2,
      totalInvoicedInr: '150000.00',
      totalCollectedInr: '118000.00',
      avgLtvInr: '75000.00',
      medianLtvInr: '75000.00',
      avgTenureDays: 34,
      wonDeals: 2,
      avgDealSizeInr: '75000.00',
    });

    const lifetime = await get('client-ltv').expect(200);
    expect(lifetime.body.range).toBeNull();
    expect(lifetime.body.clients.find((c: { id: string }) => c.id === ids.clientA)).toMatchObject({ invoicedInr: '100000.00', wonDeals: 1 });
  });

  it('GET /reports/retention: monthly active / new / churned clients and churn rate', async () => {
    const res = await get('retention', { from: '2019-01-15T00:00:00.000Z', to: '2019-03-25T00:00:00.000Z' }).expect(200);
    expect(res.body.months.map((m: { key: string; startActive: number; new: number; churned: number; endActive: number; churnRatePercent: number }) => [
      m.key, m.startActive, m.new, m.churned, m.endActive, m.churnRatePercent,
    ])).toEqual([
      ['2019-01', 0, 0, 0, 0, 0],
      ['2019-02', 0, 1, 0, 1, 0],
      ['2019-03', 1, 1, 1, 1, 100],
    ]);
    expect(res.body.summary).toMatchObject({ startActive: 0, endActive: 1, totalNew: 2, totalChurned: 1, avgMonthlyChurnPercent: 100 });
  });

  it('GET /reports/sla: first-response and resolution times', async () => {
    const res = await get('sla', { from: FROM, to: TO }).expect(200);
    expect(res.body.overall).toEqual({
      conversations: 2,
      responded: 2,
      awaitingFirstResponse: 0,
      resolved: 1,
      avgFirstResponseMinutes: 30,
      medianFirstResponseMinutes: 30,
      avgReplyMinutes: 30,
      avgResolutionMinutes: 180,
      medianResolutionMinutes: 180,
    });
    const byChannel = Object.fromEntries((res.body.byChannel as { channel: string; avgFirstResponseMinutes: number }[]).map((c) => [c.channel, c.avgFirstResponseMinutes]));
    expect(byChannel).toEqual({ email: 45, whatsapp: 15 });
    expect(res.body.byAssignee.find((a: { assignee: { id: string } | null }) => a.assignee?.id === ids.member)).toMatchObject({ conversations: 1, avgFirstResponseMinutes: 45 });
  });

  it('validates ranges and enforces reports:read / staff-only access', async () => {
    const paths = ['sales-funnel', 'lead-source-roi', 'revenue-by-service', 'utilization', 'project-profitability', 'client-ltv', 'retention', 'sla'];
    for (const path of paths) {
      const bad = await get(path, { from: TO, to: FROM }).expect(400);
      expect(bad.body).toMatchObject({ statusCode: 400, error: 'Bad Request', message: '`from` must not be after `to`' });
      expect(bad.body.path).toMatch(new RegExp(`^${API}/reports/${path}\\?`));
    }
    const devToken = await login(`e2e-dev-${RUN}@logisaar.in`, 'Report@1234', 'logisaar');
    const portalToken = await login('portal@client-demo.in', 'Client@123');
    for (const path of paths) {
      await http().get(`${API}/reports/${path}`).set(auth(devToken)).expect(403);
      await http().get(`${API}/reports/${path}`).set(auth(portalToken)).expect(403);
      await http().get(`${API}/reports/${path}`).expect(401);
    }
  });

  it('scopes every report to the caller organization', async () => {
    const slug = `e2e-reports-${RUN}`;
    const org = await prisma.organization.create({ data: { name: `Reports Other ${RUN}`, slug } });
    ids.otherOrg = org.id;
    const role = await prisma.role.create({ data: { organizationId: org.id, name: 'admin', isSystem: true } });
    const perm = await prisma.permission.findFirstOrThrow({ where: { key: 'reports:read' } });
    await prisma.rolePermission.create({ data: { organizationId: org.id, roleId: role.id, permissionId: perm.id } });
    await prisma.user.create({ data: { organizationId: org.id, roleId: role.id, email: 'admin@logisaar.in', name: 'Other Admin', passwordHash: await bcrypt.hash('Other@1234', 10) } });
    const other = await login('admin@logisaar.in', 'Other@1234', slug);

    const q = { from: FROM, to: TO };
    const as = (path: string, query: Record<string, string> = q) => http().get(`${API}/reports/${path}`).query(query).set(auth(other)).expect(200);
    expect((await as('sales-funnel')).body.totals.created).toBe(0);
    expect((await as('sales-funnel')).body.deals.totals.created).toBe(0);
    expect((await as('lead-source-roi')).body.sources).toEqual([]);
    expect((await as('revenue-by-service')).body.totals.revenueInr).toBe('0.00');
    expect((await as('utilization')).body.members).toEqual([]);
    expect((await as('project-profitability', {})).body.projects).toEqual([]);
    expect((await as('client-ltv', {})).body.clients).toEqual([]);
    expect((await as('retention')).body.summary.totalNew).toBe(0);
    expect((await as('sla')).body.overall.conversations).toBe(0);
  });
});
