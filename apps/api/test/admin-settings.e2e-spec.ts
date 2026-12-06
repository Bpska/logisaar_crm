import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { PrismaService } from '../src/common/prisma/prisma.service';

const API = '/api/v1';
const RUN = Date.now().toString(36);

describe('Settings & Admin (e2e, real Postgres)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken: string;
  const created = { clients: [] as string[], apiKeys: [] as string[], pipelines: [] as string[] };

  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    configureApp(app);
    await app.listen(0);
    void (app.getHttpServer().address() as AddressInfo);
    prisma = app.get(PrismaService);
    const res = await http().post(`${API}/auth/login`).send({ email: 'admin@logisaar.in', password: 'Admin@123' }).expect(200);
    adminToken = res.body.accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.apiKey.deleteMany({ where: { id: { in: created.apiKeys } } });
      await prisma.pipelineStage.deleteMany({ where: { pipelineId: { in: created.pipelines } } });
      await prisma.pipeline.deleteMany({ where: { id: { in: created.pipelines } } });
      await prisma.client.deleteMany({ where: { id: { in: created.clients } } });
      await prisma.auditLog.deleteMany({ where: { entityId: { in: [...created.apiKeys, ...created.pipelines, ...created.clients] } } });
    }
    await app.close();
  });

  describe('API keys', () => {
    let fullKey: string;
    let keyId: string;

    it('generates a key once, never returning it again', async () => {
      const res = await http()
        .post(`${API}/api-keys`)
        .set(auth(adminToken))
        .send({ name: `E2E key ${RUN}` })
        .expect(201);
      expect(res.body.key).toMatch(/^lsk_/);
      expect(res.body.keyPrefix).toBe(res.body.key.slice(0, res.body.keyPrefix.length));
      fullKey = res.body.key;
      keyId = res.body.id;
      created.apiKeys.push(keyId);

      const list = await http().get(`${API}/api-keys`).set(auth(adminToken)).expect(200);
      const row = list.body.data.find((k: { id: string }) => k.id === keyId);
      expect(row).toBeDefined();
      expect(row.key).toBeUndefined();
    });

    it('authenticates a request with the full API key as a bearer token', async () => {
      await http().get(`${API}/leads`).set(auth(fullKey)).expect(200);
    });

    it('rejects the key once revoked', async () => {
      await http().delete(`${API}/api-keys/${keyId}`).set(auth(adminToken)).expect(204);
      await http().get(`${API}/leads`).set(auth(fullKey)).expect(401);
    });
  });

  it('lists webhooks-log entries (possibly empty, but paginated correctly)', async () => {
    const res = await http().get(`${API}/webhooks-log`).set(auth(adminToken)).expect(200);
    expect(res.body).toHaveProperty('data');
    expect(res.body).toHaveProperty('meta.total');
  });

  it('streams a CSV export of an entity', async () => {
    const res = await http().get(`${API}/export/leads`).set(auth(adminToken)).expect(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text.split('\n')[0]).toContain('id');
  });

  it('streams a zip export of all entities', async () => {
    const res = await http().get(`${API}/export/all.zip`).buffer(true).parse((res2, cb) => {
      const chunks: Buffer[] = [];
      res2.on('data', (c: Buffer) => chunks.push(c));
      res2.on('end', () => cb(null, Buffer.concat(chunks)));
    }).set(auth(adminToken)).expect(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('pipeline + stage CRUD: create, reorder, delete', async () => {
    const createRes = await http()
      .post(`${API}/pipelines`)
      .set(auth(adminToken))
      .send({ name: `E2E Pipeline ${RUN}`, stages: [{ name: 'A', probability: 10 }, { name: 'B', probability: 50 }] })
      .expect(201);
    const pipelineId = createRes.body.id;
    created.pipelines.push(pipelineId);
    const [stageA, stageB] = createRes.body.stages;

    const reordered = await http()
      .put(`${API}/pipelines/${pipelineId}/stages/order`)
      .set(auth(adminToken))
      .send({ stageIds: [stageB.id, stageA.id] })
      .expect(200);
    expect(reordered.body.stages[0].id).toBe(stageB.id);

    await http().delete(`${API}/pipelines/${pipelineId}`).set(auth(adminToken)).expect(204);
    created.pipelines = created.pipelines.filter((id) => id !== pipelineId);
  });

  describe('GDPR export & delete', () => {
    let clientId: string;

    beforeAll(async () => {
      const res = await http()
        .post(`${API}/clients`)
        .set(auth(adminToken))
        .send({ name: `E2E GDPR Client ${RUN}`, email: `gdpr-${RUN}@example.com`, status: 'active' })
        .expect(201);
      clientId = res.body.id;
      created.clients.push(clientId);
    });

    it('exports every record linked to the client', async () => {
      const res = await http().get(`${API}/clients/${clientId}/gdpr-export`).set(auth(adminToken)).expect(200);
      for (const key of ['client', 'contacts', 'projects', 'conversations', 'invoices', 'files', 'notes']) {
        expect(res.body).toHaveProperty(key);
      }
      expect(res.body.client.id).toBe(clientId);
    });

    it('refuses deletion without confirm: true', async () => {
      await http().post(`${API}/clients/${clientId}/gdpr-delete`).set(auth(adminToken)).send({ confirm: false, reason: 'test' }).expect(400);
    });

    it('anonymizes the client on confirmed deletion', async () => {
      const res = await http()
        .post(`${API}/clients/${clientId}/gdpr-delete`)
        .set(auth(adminToken))
        .send({ confirm: true, reason: 'E2E data-subject deletion test' })
        .expect(200);
      expect(res.body.retentionNote).toMatch(/retained/i);

      const after = await http().get(`${API}/clients/${clientId}`).set(auth(adminToken)).expect(200);
      expect(after.body.name).toBe('[deleted]');
      expect(after.body.email).toBeNull();
    });
  });
});
