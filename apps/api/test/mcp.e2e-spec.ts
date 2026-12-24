import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { hashPassword } from '../src/auth/crypto.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { createTestApp, createTestPrisma, loadSeed } from './utils.js';

const TOKEN = 'token-de-teste-com-mais-de-32-caracteres';
const PASSWORD = 'uma-senha-bem-comprida';
const EMAIL = 'mcp@example.com';

describe('MCP (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;

  const http = () => request(app.getHttpServer());
  const rpc = (method: string, params: object = {}) =>
    http()
      .post('/api/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send({ jsonrpc: '2.0', id: 1, method, params });
  const authed = (method: string, params?: object) =>
    rpc(method, params).set('Authorization', `Bearer ${TOKEN}`);

  const call = async (name: string, args: object = {}) => {
    const res = await authed('tools/call', { name, arguments: args }).expect(
      200,
    );
    const data = res.text.match(/^data: (\{.*)$/m)?.[1] ?? res.text;
    const { result } = JSON.parse(data);
    const text: string = result.content[0].text;
    return {
      isError: result.isError === true,
      text,
      value: result.isError ? null : JSON.parse(text),
    };
  };

  beforeAll(async () => {
    prisma = createTestPrisma();
    await loadSeed(prisma);
    await prisma.user.deleteMany();
    await prisma.user.create({
      data: { email: EMAIL, passwordHash: await hashPassword(PASSWORD) },
    });
    app = await createTestApp();
  });

  beforeEach(() => {
    vi.stubEnv('MCP_TOKEN', TOKEN);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await prisma.user.deleteMany();
    await prisma.$disconnect();
    await app.close();
  });

  describe('access', () => {
    it.each([
      ['Cf-Ray', 'abc'],
      ['Cf-Connecting-Ip', '192.168.15.10'],
      ['Host', 'alcantara.dev.br'],
      ['X-Forwarded-Host', 'alcantara.dev.br'],
      ['X-Forwarded-For', '203.0.113.9'],
      ['Origin', 'http://192.168.15.3'],
    ])('hides the route from requests with %s: %s', async (name, value) => {
      await authed('tools/list').set(name, value).expect(404);
      await http()
        .post('/api/mcp/media')
        .set('Authorization', `Bearer ${TOKEN}`)
        .set(name, value)
        .expect(404);
    });

    it('accepts requests addressed to the LAN IP', async () => {
      await authed('tools/list').set('Host', '192.168.15.3:20001').expect(200);
    });

    it('requires the token', async () => {
      await rpc('tools/list').expect(401);
      await rpc('tools/list').set('Authorization', 'Bearer errado').expect(401);
    });

    it('is off without a long enough token', async () => {
      vi.stubEnv('MCP_TOKEN', '');
      await rpc('tools/list').set('Authorization', 'Bearer ').expect(404);
      vi.stubEnv('MCP_TOKEN', 'curto');
      await rpc('tools/list').set('Authorization', 'Bearer curto').expect(404);
    });

    it('does not open the admin API', async () => {
      await http()
        .get('/api/admin/content')
        .set('Authorization', `Bearer ${TOKEN}`)
        .expect(401);
    });
  });

  describe('tools', () => {
    it('edits, publishes, records and undoes a change', async () => {
      const { value: read } = await call('ler_conteudo', { secao: 'profile' });
      const edited = await call('editar_conteudo', {
        versao: read.versao,
        operacoes: [
          { op: 'replace', path: '/profile/headline/pt', value: 'Via MCP' },
        ],
      });
      expect(edited.value.alterado).toEqual(['profile']);
      const published = await http().get('/api/v1/profile').expect(200);
      expect(published.body.data.headline).toBe('Via MCP');

      const { value: history } = await call('historico', { limite: 1 });
      expect(history[0]).toMatchObject({ actor: EMAIL, changed: ['profile'] });

      await call('desfazer', { id: history[0].id });
      const restored = await http().get('/api/v1/profile').expect(200);
      expect(restored.body.data.headline).toBe(read.profile.headline.pt);
    });

    it('saves nothing when the result is invalid, stale or unchanged', async () => {
      const { value: read } = await call('ler_conteudo', { secao: 'projects' });
      const edit = (versao: string, path: string, value: unknown) =>
        call('editar_conteudo', {
          versao,
          operacoes: [{ op: 'replace', path, value }],
        });

      const invalid = await edit(read.versao, '/projects/0/skills', ['Cobol']);
      expect(invalid.isError).toBe(true);
      expect(invalid.text).toContain('Cobol');
      const stale = await edit(
        '2000-01-01T00:00:00.000Z',
        '/projects/0/name',
        'Outro',
      );
      expect(stale.isError).toBe(true);
      const same = await edit(
        read.versao,
        '/projects/0/name',
        read.projects[0].name,
      );
      expect(same.isError).toBe(true);

      const { value: after } = await call('ler_conteudo', {
        secao: 'projects',
      });
      expect(after).toEqual(read);
    });

    it('uploads an image and lists it', async () => {
      const image = await readFile(
        join(import.meta.dirname, '../prisma/seed-media/grafeno-home.jpg'),
      );
      const upload = await http()
        .post('/api/mcp/media')
        .set('Authorization', `Bearer ${TOKEN}`)
        .attach('file', image, 'shot.jpg')
        .expect(201);
      const { value: images } = await call('listar_imagens');
      expect(images.map((i: { ref: string }) => i.ref)).toContain(
        upload.body.ref,
      );
    });
  });

  describe('open dev admin', () => {
    let devApp: NestExpressApplication;
    const dev = () => request(devApp.getHttpServer());

    beforeAll(async () => {
      vi.stubEnv('DEV_OPEN_ADMIN', '1');
      devApp = await createTestApp();
    });
    beforeEach(() => {
      vi.stubEnv('DEV_OPEN_ADMIN', '1');
    });
    afterAll(() => devApp.close());

    it('opens the admin without a password, creating the user if needed', async () => {
      await prisma.user.deleteMany();
      const answers = await Promise.all(
        [1, 2, 3].map(() => dev().get('/api/admin/auth/me')),
      );
      expect(answers.map((res) => res.status)).toEqual([200, 200, 200]);
      expect(await prisma.user.count()).toBe(1);
    });

    it('refuses everything from outside the LAN', async () => {
      for (const path of ['/api/admin/auth/me', '/api/v1/profile']) {
        await dev().get(path).set('Cf-Ray', 'abc').expect(403);
        await dev().get(path).set('Host', 'evil.example').expect(403);
      }
    });

    it('still requires the CSRF header on writes', async () => {
      await dev().put('/api/admin/content').send({}).expect(403);
    });

    it('is ignored in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      await dev().get('/api/admin/auth/me').expect(401);
      vi.stubEnv('MCP_TOKEN', '');
      await dev().post('/api/mcp').send({}).expect(404);
    });
  });
});
