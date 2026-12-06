import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { EmailTrackingService, BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD } from '../src/modules/email/email-tracking.service';
import { EmailSequencesService } from '../src/modules/email/email-sequences.service';
import { UnsubscribesService } from '../src/modules/email/unsubscribes.service';

/**
 * Communication Hub: email open/click tracking, one-click unsubscribe, bounce handling,
 * drip sequences and the inbound-email webhook. Run against a SEPARATE seeded database, e.g.
 *   DATABASE_URL=postgresql://postgres:bps@localhost:5432/logisaar_crm_g?schema=public pnpm --filter api test:e2e comms-hub
 */
const API = '/api/v1';
const RUN = Date.now().toString(36);
const INBOUND_SECRET = 'e2e-inbound-secret';

describe('Communication Hub: tracking, unsubscribes, sequences, inbound webhook (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tracking: EmailTrackingService;
  let sequences: EmailSequencesService;
  let unsubscribes: UnsubscribesService;
  let adminToken: string;
  let adminId: string;
  let orgId: string;

  const created = {
    leads: [] as string[],
    templates: [] as string[],
    sequences: [] as string[],
  };

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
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
    return res.body as { id: string; email: string };
  }
  async function createTemplate(suffix: string, bodyHtml = '<html><body><p>Hello {{lead.name}}</p><a href="https://example.com/offer">Offer</a></body></html>') {
    const res = await http()
      .post(`${API}/email-templates`)
      .set(auth(adminToken))
      .send({ name: `E2E Template ${suffix} ${RUN}`, subject: `Subject ${suffix} ${RUN}`, bodyHtml })
      .expect(201);
    created.templates.push(res.body.id);
    return res.body as { id: string };
  }

  beforeAll(async () => {
    process.env.EMAIL_INBOUND_WEBHOOK_SECRET = INBOUND_SECRET;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
    configureApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);
    tracking = app.get(EmailTrackingService);
    sequences = app.get(EmailSequencesService);
    unsubscribes = app.get(UnsubscribesService);
    const admin = await login('admin@logisaar.in', 'Admin@123');
    adminToken = admin.accessToken;
    adminId = admin.user.id;
    orgId = (await prisma.user.findFirstOrThrow({ where: { id: adminId } })).organizationId;
  });

  afterAll(async () => {
    if (prisma) {
      const leadIds = created.leads;
      const convIds = (await prisma.conversation.findMany({ where: { leadId: { in: leadIds } }, select: { id: true } })).map((c) => c.id);
      const enrollmentIds = (await prisma.emailSequenceEnrollment.findMany({ where: { sequenceId: { in: created.sequences } }, select: { id: true } })).map((e) => e.id);
      const msgIds = (await prisma.message.findMany({ where: { conversationId: { in: convIds } }, select: { id: true } })).map((m) => m.id);
      await prisma.emailEvent.deleteMany({ where: { messageId: { in: msgIds } } });
      await prisma.emailSequenceEnrollment.deleteMany({ where: { id: { in: enrollmentIds } } });
      await prisma.emailSequenceStep.deleteMany({ where: { sequenceId: { in: created.sequences } } });
      await prisma.emailSequence.deleteMany({ where: { id: { in: created.sequences } } });
      await prisma.message.deleteMany({ where: { conversationId: { in: convIds } } });
      await prisma.conversation.deleteMany({ where: { id: { in: convIds } } });
      await prisma.unsubscribe.deleteMany({ where: { organizationId: orgId, email: { contains: RUN } } });
      await prisma.emailTemplate.deleteMany({ where: { id: { in: created.templates } } });
      await prisma.webhookLog.deleteMany({ where: { eventType: 'email_inbound', payload: { path: ['subject'], string_contains: RUN } } }).catch(() => undefined);
      await prisma.notification.deleteMany({ where: { entityId: { in: leadIds } } });
      await prisma.activityLog.deleteMany({ where: { entityId: { in: leadIds } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: leadIds } } });
      await prisma.lead.deleteMany({ where: { id: { in: leadIds } } });
    }
    await app?.close();
  });

  // ---------------------------------------------------------------------------
  describe('send + open/click tracking', () => {
    let leadId: string;
    let leadEmail: string;
    let messageId: string;

    beforeAll(async () => {
      const lead = await createLead();
      leadId = lead.id;
      leadEmail = lead.email;
    });

    it('sends an email and records it as sent', async () => {
      const res = await http()
        .post(`${API}/comms/email/send`)
        .set(auth(adminToken))
        .send({ leadId, to: leadEmail, subject: `Hi ${RUN}`, html: '<p>Hello</p><a href="https://example.com/a">click me</a>' })
        .expect(201);
      messageId = res.body.id;
      expect(['sent', 'queued']).toContain(res.body.status);
    });

    it('records an open via the public pixel endpoint, even for repeated requests', async () => {
      await http().get(`${API}/e/${messageId}/pixel.png`).expect(200);
      await http().get(`${API}/e/${messageId}/pixel.png`).expect(200);
      const opens = await prisma.emailEvent.count({ where: { messageId, type: 'open' } });
      expect(opens).toBe(2);
    });

    it('returns the pixel even for an unknown message id (never errors)', async () => {
      await http().get(`${API}/e/00000000-0000-4000-8000-000000000000/pixel.png`).expect(200);
    });

    it('records a click and redirects to the target url', async () => {
      const res = await http().get(`${API}/e/${messageId}/click`).query({ url: 'https://example.com/a' }).expect(302);
      expect(res.headers.location).toBe('https://example.com/a');
      const clicks = await prisma.emailEvent.findMany({ where: { messageId, type: 'click' } });
      expect(clicks).toHaveLength(1);
      expect(clicks[0]?.url).toBe('https://example.com/a');
    });

    it('rejects an unsafe redirect scheme and falls back to "/"', async () => {
      const res = await http().get(`${API}/e/${messageId}/click`).query({ url: 'javascript:alert(1)' }).expect(302);
      expect(res.headers.location).toBe('/');
      const clicks = await prisma.emailEvent.count({ where: { messageId, type: 'click' } });
      expect(clicks).toBe(1); // unchanged - the unsafe click was not recorded
    });
  });

  // ---------------------------------------------------------------------------
  describe('bounce handling -> auto-unsubscribe', () => {
    it('auto-unsubscribes an address after BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD bounces', async () => {
      const lead = await createLead();
      const address = lead.email;
      const send = await http().post(`${API}/comms/email/send`).set(auth(adminToken)).send({ leadId: lead.id, to: address, subject: `Bounce ${RUN}`, html: '<p>hi</p>' }).expect(201);

      for (let i = 0; i < BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD - 1; i++) {
        await tracking.recordBounce(orgId, send.body.id, address);
      }
      let unsub = await prisma.unsubscribe.findUnique({ where: { organizationId_email: { organizationId: orgId, email: address.toLowerCase() } } });
      expect(unsub).toBeNull();

      await tracking.recordBounce(orgId, send.body.id, address);
      unsub = await prisma.unsubscribe.findUnique({ where: { organizationId_email: { organizationId: orgId, email: address.toLowerCase() } } });
      expect(unsub).not.toBeNull();
      expect(unsub?.source).toBe('bounce_threshold');

      const bounceEvents = await prisma.emailEvent.count({ where: { messageId: send.body.id, type: 'bounce' } });
      expect(bounceEvents).toBe(BOUNCE_AUTO_UNSUBSCRIBE_THRESHOLD);
    });
  });

  // ---------------------------------------------------------------------------
  describe('one-click unsubscribe token flow', () => {
    it('confirms a valid token, rejects a tampered one, and is idempotent when already used', async () => {
      const lead = await createLead();
      const email = lead.email;
      const token = unsubscribes.buildToken(orgId, email);

      const res = await http().get(`${API}/public/unsubscribe/${token}`).expect(200);
      expect(res.body).toMatchObject({ unsubscribed: true, email: email.toLowerCase() });
      const row = await prisma.unsubscribe.findUnique({ where: { organizationId_email: { organizationId: orgId, email: email.toLowerCase() } } });
      expect(row).not.toBeNull();

      // tampered: flip a char in the signature part
      const [body, sig] = token.split('.') as [string, string];
      const tamperedSig = sig.slice(0, -1) + (sig.at(-1) === 'a' ? 'b' : 'a');
      const tampered = `${body}.${tamperedSig}`;
      const bad = await http().get(`${API}/public/unsubscribe/${tampered}`).expect(200);
      expect(bad.body).toMatchObject({ unsubscribed: false, email: '' });

      // already used: re-confirming the same valid token does not error or duplicate the row
      const again = await http().get(`${API}/public/unsubscribe/${token}`).expect(200);
      expect(again.body).toMatchObject({ unsubscribed: true, email: email.toLowerCase() });
      const count = await prisma.unsubscribe.count({ where: { organizationId: orgId, email: email.toLowerCase() } });
      expect(count).toBe(1);

      // POST has the same effect (List-Unsubscribe-Post)
      await http().post(`${API}/public/unsubscribe/${token}`).expect(200);
    });

    it('blocks sends to an unsubscribed address', async () => {
      const lead = await createLead();
      const email = lead.email;
      const token = unsubscribes.buildToken(orgId, email);
      await http().get(`${API}/public/unsubscribe/${token}`).expect(200);
      const send = await http().post(`${API}/comms/email/send`).set(auth(adminToken)).send({ leadId: lead.id, to: email, subject: `x ${RUN}`, html: '<p>x</p>' }).expect(201);
      const msg = await prisma.message.findUniqueOrThrow({ where: { id: send.body.id } });
      expect(msg.status).toBe('failed');
      expect(msg.error).toMatch(/unsubscribed/i);
    });
  });

  // ---------------------------------------------------------------------------
  describe('drip sequences', () => {
    let sequenceId: string;
    let step1Id: string;
    let step2Id: string;

    beforeAll(async () => {
      step1Id = (await createTemplate('step1')).id;
      step2Id = (await createTemplate('step2')).id;
      const res = await http().post(`${API}/email-sequences`).set(auth(adminToken)).send({ name: `E2E Sequence ${RUN}` }).expect(201);
      sequenceId = res.body.id;
      created.sequences.push(sequenceId);
      await http()
        .put(`${API}/email-sequences/${sequenceId}/steps`)
        .set(auth(adminToken))
        .send({
          steps: [
            { order: 1, delayHours: 0, emailTemplateId: step1Id },
            { order: 2, delayHours: 0, emailTemplateId: step2Id },
          ],
        })
        .expect(200);
    });

    it('enrolls a contact and advances through both steps to completed', async () => {
      const lead = await createLead();
      const enroll = await http().post(`${API}/email-sequences/${sequenceId}/enroll`).set(auth(adminToken)).send({ leadId: lead.id, email: lead.email }).expect(201);
      const enrollmentId = enroll.body.id;
      expect(enroll.body).toMatchObject({ status: 'active', currentStep: 0 });

      // step 1 is immediately due (delayHours: 0)
      const advanced1 = await sequences.processOne(orgId, enrollmentId);
      expect(advanced1).toBe(true);
      let enrollment = await prisma.emailSequenceEnrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(enrollment.currentStep).toBe(1);
      expect(enrollment.status).toBe('active');

      // step 2
      const advanced2 = await sequences.processOne(orgId, enrollmentId);
      expect(advanced2).toBe(true);
      enrollment = await prisma.emailSequenceEnrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(enrollment.status).toBe('completed');
      expect(enrollment.currentStep).toBe(2);

      const messages = await prisma.message.findMany({ where: { toAddress: lead.email.toLowerCase() }, orderBy: { createdAt: 'asc' } });
      expect(messages.length).toBeGreaterThanOrEqual(2);
    });

    it('stops an enrollment on unsubscribe (stop-on-unsubscribe) before the next step sends', async () => {
      const lead = await createLead();
      const enroll = await http().post(`${API}/email-sequences/${sequenceId}/enroll`).set(auth(adminToken)).send({ leadId: lead.id, email: lead.email }).expect(201);
      const enrollmentId = enroll.body.id;

      const token = unsubscribes.buildToken(orgId, lead.email);
      await http().get(`${API}/public/unsubscribe/${token}`).expect(200);

      const advanced = await sequences.processOne(orgId, enrollmentId);
      expect(advanced).toBe(false);
      const enrollment = await prisma.emailSequenceEnrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(enrollment.status).toBe('stopped');
      expect(enrollment.stoppedReason).toBe('unsubscribed');
    });

    it('can also be stopped manually via the stop endpoint', async () => {
      const lead = await createLead();
      const enroll = await http().post(`${API}/email-sequences/${sequenceId}/enroll`).set(auth(adminToken)).send({ leadId: lead.id, email: lead.email }).expect(201);
      const res = await http().post(`${API}/email-sequences/enrollments/${enroll.body.id}/stop`).set(auth(adminToken)).expect(200);
      expect(res.body).toMatchObject({ status: 'stopped' });
    });
  });

  // ---------------------------------------------------------------------------
  describe('inbound email webhook', () => {
    const postInbound = (payload: Record<string, unknown>, secret: string | undefined) => {
      const req = http().post(`${API}/webhooks/email-inbound`);
      if (secret !== undefined) req.set('X-Webhook-Secret', secret);
      return req.send(payload);
    };

    it('rejects a missing or incorrect secret', async () => {
      await postInbound({ from: `inbound.${RUN}@example.com`, subject: `No secret ${RUN}`, text: 'hi' }, undefined).expect(401);
      await postInbound({ from: `inbound.${RUN}@example.com`, subject: `Wrong secret ${RUN}`, text: 'hi' }, 'wrong-secret').expect(401);
    });

    it('threads a reply to the matching lead by sender email', async () => {
      const lead = await createLead();
      const messageId = `inbound-${RUN}-1`;
      const res = await postInbound({ messageId, from: lead.email, subject: `Re: hello ${RUN}`, text: `Reply body ${RUN}` }, INBOUND_SECRET).expect(200);
      expect(res.body.status).toBe('processed');

      const conversation = await prisma.conversation.findFirstOrThrow({ where: { leadId: lead.id, channel: 'email' } });
      const message = await prisma.message.findFirstOrThrow({ where: { conversationId: conversation.id, direction: 'inbound' } });
      expect(message.fromAddress).toBe(lead.email.toLowerCase());
      expect(message.body).toBe(`Reply body ${RUN}`);
    });

    it('threads a reply by inReplyTo against the original outbound message', async () => {
      const lead = await createLead();
      const sent = await http().post(`${API}/comms/email/send`).set(auth(adminToken)).send({ leadId: lead.id, to: lead.email, subject: `Original ${RUN}`, html: '<p>hi</p>' }).expect(201);
      const providerMessageId = (await prisma.message.findUniqueOrThrow({ where: { id: sent.body.id } })).providerMessageId;
      expect(providerMessageId).toBeTruthy();

      const inboundId = `inbound-${RUN}-2`;
      const res = await postInbound({ messageId: inboundId, inReplyTo: providerMessageId, from: lead.email, subject: `Re: Original ${RUN}`, text: `Threaded reply ${RUN}` }, INBOUND_SECRET).expect(200);
      expect(res.body.status).toBe('processed');

      const conversation = await prisma.conversation.findFirstOrThrow({ where: { id: (await prisma.message.findUniqueOrThrow({ where: { id: sent.body.id } })).conversationId } });
      const reply = await prisma.message.findFirstOrThrow({ where: { conversationId: conversation.id, direction: 'inbound', body: `Threaded reply ${RUN}` } });
      expect(reply.providerMessageId).toBe(inboundId);
    });

    it('redelivery of the same messageId is idempotent (processed once)', async () => {
      const lead = await createLead();
      const messageId = `inbound-${RUN}-3`;
      const payload = { messageId, from: lead.email, subject: `Dup ${RUN}`, text: `Dup body ${RUN}` };
      const first = await postInbound(payload, INBOUND_SECRET).expect(200);
      expect(first.body.status).toBe('processed');
      const second = await postInbound(payload, INBOUND_SECRET).expect(200);
      expect(second.body.status).toBe('duplicate');

      const count = await prisma.message.count({ where: { providerMessageId: messageId, direction: 'inbound' } });
      expect(count).toBe(1);
    });
  });
});
