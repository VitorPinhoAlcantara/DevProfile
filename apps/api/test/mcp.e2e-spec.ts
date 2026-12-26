import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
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

  describe('through Cloudflare Access', () => {
    const ISSUER = 'https://time.cloudflareaccess.com';
    const AUD = 'aud-do-mcp';
    let privateKey: CryptoKey;

    const sign = (
      claims: { iss?: string; aud?: string; email?: string; exp?: string } = {},
      key = privateKey,
    ) =>
      new SignJWT({ email: claims.email ?? EMAIL })
        .setProtectedHeader({ alg: 'RS256', kid: 'teste' })
        .setIssuer(claims.iss ?? ISSUER)
        .setAudience(claims.aud ?? AUD)
        .setIssuedAt()
        .setExpirationTime(claims.exp ?? '5m')
        .sign(key);
    const remote = (jwt: string, method = 'tools/list', params?: object) =>
      rpc(method, params)
        .set('Host', 'mcp.example.com')
        .set('Cf-Ray', 'abc')
        .set('Cf-Access-Jwt-Assertion', jwt);

    beforeAll(async () => {
      const pair = await generateKeyPair('RS256');
      privateKey = pair.privateKey;
      const jwk = {
        ...(await exportJWK(pair.publicKey)),
        kid: 'teste',
        alg: 'RS256',
      };
      vi.stubGlobal('fetch', async () => Response.json({ keys: [jwk] }));
    });
    beforeEach(() => {
      vi.stubEnv('MCP_ACCESS_ISSUER', ISSUER);
      vi.stubEnv('MCP_ACCESS_AUD', AUD);
      vi.stubEnv('MCP_ACCESS_EMAIL', EMAIL);
    });
    afterAll(() => {
      vi.unstubAllGlobals();
    });

    it('lets the owner read and draft CVs, but not publish', async () => {
      const res = await remote(await sign()).expect(200);
      expect(res.text).toContain('ler_conteudo');
      expect(res.text).toContain('editar_curriculo_vaga');
      expect(res.text).not.toContain('"editar_conteudo"');
      expect(res.text).not.toContain('"desfazer"');

      const refused = await remote(await sign(), 'tools/call', {
        name: 'editar_conteudo',
        arguments: { versao: '', operacoes: [] },
      });
      expect(refused.text).toMatch(/not found/i);
    });

    it('does not take uploads', async () => {
      for (const path of ['/api/mcp/media', '/api/mcp/MEDIA/']) {
        await http()
          .post(path)
          .set('Cf-Ray', 'abc')
          .set('Cf-Access-Jwt-Assertion', await sign())
          .expect(404);
      }
    });

    it('refuses any login that is not the owner of this application', async () => {
      const other = await generateKeyPair('RS256');
      const tokens = [
        'lixo',
        await sign({ email: 'outra@example.com' }),
        await sign({ aud: 'outra-aplicacao' }),
        await sign({ iss: 'https://outro.cloudflareaccess.com' }),
        await sign({ exp: '-5m' }),
        await sign({}, other.privateKey),
      ];
      for (const token of tokens) await remote(token).expect(404);
      await remote(await sign())
        .set('Origin', 'https://evil.example')
        .expect(404);
    });

    it('is off until every setting is present', async () => {
      const token = await sign();
      for (const name of ['ISSUER', 'AUD', 'EMAIL']) {
        vi.stubEnv(`MCP_ACCESS_${name}`, '');
        await remote(token).expect(404);
        vi.stubEnv(
          `MCP_ACCESS_${name}`,
          { ISSUER, AUD, EMAIL }[name] as string,
        );
      }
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

    it('adapts the CV of a job without touching the portfolio', async () => {
      const { value: created } = await call('criar_curriculo_vaga', {
        company: 'Empresa MCP',
        role: 'Dev',
      });
      const edited = await call('editar_curriculo_vaga', {
        id: created.id,
        versao: created.version,
        operacoes: [
          { op: 'replace', path: '/document/headline', value: 'Para a vaga' },
        ],
      });
      expect(edited.value.document.headline).toBe('Para a vaga');
      expect(edited.value.report.pages).toBe(2);
      const profile = await http().get('/api/v1/profile').expect(200);
      expect(profile.body.data.headline).not.toBe('Para a vaga');

      const invalid = await call('editar_curriculo_vaga', {
        id: created.id,
        versao: edited.value.version,
        operacoes: [
          {
            op: 'replace',
            path: '/document/contacts/0/url',
            value: 'javascript:alert(1)',
          },
        ],
      });
      expect(invalid.isError).toBe(true);
      const { value: list } = await call('listar_curriculos_vagas');
      expect(list.map((a: { id: string }) => a.id)).toContain(created.id);
    });

    it('asks before publishing a CV outside two pages', async () => {
      const { value: read } = await call('ler_conteudo', {
        secao: 'projects',
      });
      const edit = (confirmar_paginas: boolean) =>
        call('editar_conteudo', {
          versao: read.versao,
          confirmar_paginas,
          operacoes: [
            {
              op: 'replace',
              path: '/projects/0/cvBullets/pt',
              value: Array(120).fill('Um tópico longo o bastante para ocupar'),
            },
          ],
        });
      const refused = await edit(false);
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain('duas páginas');
      const { value: after } = await call('ler_conteudo', {
        secao: 'projects',
      });
      expect(after).toEqual(read);

      expect((await edit(true)).isError).toBeFalsy();
      const { value: history } = await call('historico', { limite: 1 });
      await call('desfazer', { id: history[0].id });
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
