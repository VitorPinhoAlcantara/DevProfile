import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import {
  ADMIN_HEADER,
  type AdminContent,
  type CvApplication,
  cvApplicationSchema,
} from '@devprofile/shared';
import { hashPassword } from '../src/auth/crypto.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';
import { createTestApp, createTestPrisma, loadSeed } from './utils.js';

const EMAIL = 'vagas@example.com';
const PASSWORD = 'uma-senha-bem-comprida';
const BASE = '/api/admin/cv/applications';

const binary = (
  res: request.Response,
  done: (err: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on('data', (chunk: Buffer) => chunks.push(chunk));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('CV per job (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaClient;
  let cookie: string;

  const http = () => request(app.getHttpServer());
  const get = (path: string) => http().get(path).set('Cookie', cookie);
  const send = (method: 'post' | 'put' | 'delete', path: string) =>
    http()[method](path).set('Cookie', cookie).set(ADMIN_HEADER, '1');

  const create = async (extra: object = {}) =>
    cvApplicationSchema.parse(
      (
        await send('post', BASE)
          .send({ company: 'Ação & Cia', role: 'Back-end Jr', ...extra })
          .expect(201)
      ).body,
    );
  const update = (a: CvApplication, patch: Partial<CvApplication>) =>
    send('put', `${BASE}/${a.id}`).send({
      company: a.company,
      role: a.role,
      jobUrl: a.jobUrl,
      description: a.description,
      notes: a.notes,
      document: a.document,
      version: a.version,
      ...patch,
    });
  const setStatus = (a: CvApplication, status: string, confirmPages = false) =>
    send('post', `${BASE}/${a.id}/status`).send({
      status,
      version: a.version,
      confirmPages,
    });
  const file = async (a: CvApplication, format: string) =>
    (
      await get(`${BASE}/${a.id}/file?format=${format}`)
        .buffer(true)
        .parse(binary)
        .expect(200)
    ).body as Buffer;
  const content = async () =>
    (await get('/api/admin/content').expect(200)).body as AdminContent;

  beforeAll(async () => {
    process.env.SITE_URL = 'https://site.test';
    prisma = createTestPrisma();
    await loadSeed(prisma);
    await prisma.cvApplication.deleteMany();
    await prisma.user.deleteMany({ where: { email: EMAIL } });
    await prisma.user.create({
      data: { email: EMAIL, passwordHash: await hashPassword(PASSWORD) },
    });
    app = await createTestApp();
    const res = await http()
      .post('/api/admin/auth/login')
      .set('CF-Connecting-IP', '198.51.100.88')
      .send({ email: EMAIL, password: PASSWORD })
      .expect(200);
    const setCookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    cookie = setCookie.find((c) => c.startsWith('dp_session='))!.split(';')[0]!;
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  it('is closed without a session', async () => {
    const created = await create();
    await http().get(BASE).expect(401);
    await http().get(`${BASE}/${created.id}/file`).expect(401);
  });

  it('starts from the default CV, with hidden items available but off', async () => {
    const created = await create({ lang: 'en' });
    expect(created).toMatchObject({ status: 'DRAFT', lang: 'en', clicks: 0 });
    expect(created.document.headings.experience).toBe(
      'Professional Experience',
    );
    expect(created.document.projects.some((p) => !p.show)).toBe(true);
    expect(created.report.pages).toBe(2);
  });

  it('keeps job links out of the links page', async () => {
    const created = await create();
    const { link } = await prisma.cvApplication.findUniqueOrThrow({
      where: { id: created.id },
      include: { link: true },
    });
    const { body } = await get('/api/admin/links').expect(200);
    const slugs = body.map((l: { slug: string }) => l.slug);
    expect(slugs).toContain('curriculo');
    expect(slugs).not.toContain(link!.slug);
  });

  it('accepts portfolio values the CV document is stricter about', async () => {
    await prisma.contactChannel.updateMany({
      where: { kind: 'PHONE' },
      data: { href: 'tel:+55 79 0000' },
    });
    await prisma.certification.updateMany({
      data: { name: 'Certificação '.repeat(12).trim() },
    });
    const created = await create();
    expect(
      created.document.contacts.find((c) => c.key === 'phone')?.url,
    ).toBeNull();
    await loadSeed(prisma);
  });

  it('edits a job without changing the portfolio, and refuses stale saves', async () => {
    const before = await content();
    const created = await create();
    const document = { ...created.document, headline: 'Só para esta vaga' };
    const saved = await update(created, { document }).expect(200);
    expect(saved.body.document.headline).toBe('Só para esta vaga');
    expect(await content()).toEqual(before);

    const stale = await update(created, { notes: 'x' }).expect(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
  });

  it('freezes both files when sent and keeps its links working', async () => {
    const created = await create();
    const sent = cvApplicationSchema.parse(
      (await setStatus(created, 'SENT').expect(200)).body,
    );
    expect(sent.sentAt).not.toBeNull();
    const [pdf, docx] = [await file(sent, 'pdf'), await file(sent, 'docx')];

    const { slug } = (await prisma.cvApplication.findUniqueOrThrow({
      where: { id: sent.id },
      include: { link: true },
    }))!.link!;
    const project = sent.document.projects.find((p) => p.show && p.link)!;

    const current = await content();
    current.content.projects = [];
    await send('put', '/api/admin/content')
      .send({ ...current, confirmPages: true })
      .expect(200);

    const redirect = await http()
      .get(`/api/r/${slug}/${project.link!.key}`)
      .expect(302);
    expect(redirect.headers.location).toBe(project.link!.url);
    expect((await file(sent, 'pdf')).equals(pdf)).toBe(true);
    expect((await file(sent, 'docx')).equals(docx)).toBe(true);
    await loadSeed(prisma);

    const locked = await update(sent, {
      document: { ...sent.document, headline: 'Outro' },
    }).expect(409);
    expect(locked.body.error.code).toBe('CV_LOCKED');
    await setStatus(sent, 'DRAFT').expect(409);
    const noted = await update(sent, { notes: 'Ligaram' }).expect(200);
    await setStatus(noted.body, 'INTERVIEW').expect(200);

    const copy = await create({ copyFrom: sent.id });
    expect(copy.status).toBe('DRAFT');
    expect(copy.document).toEqual(sent.document);
  });

  it('needs confirmation to send a CV outside two pages', async () => {
    const created = await create();
    const document = { ...created.document, projects: [], skills: [] };
    const short = (await update(created, { document }).expect(200)).body;
    expect(short.report.pages).toBe(1);
    const refused = await setStatus(short, 'SENT').expect(409);
    expect(refused.body.error.code).toBe('CV_PAGES');
    await setStatus(short, 'SENT', true).expect(200);
  });

  it('asks before the default CV leaves two pages, only when it changes', async () => {
    const current = await content();
    const shorter = structuredClone(current.content);
    shorter.projects.forEach((p) => (p.showOnCv = false));
    shorter.skillCategories.forEach((c) =>
      c.skills.forEach((s) => (s.showOnCv = false)),
    );
    const save = (body: object) => send('put', '/api/admin/content').send(body);
    const refused = await save({
      content: shorter,
      version: current.version,
    }).expect(409);
    expect(refused.body.error.code).toBe('CV_PAGES');
    expect((await content()).version).toBe(current.version);

    const saved = await save({
      content: shorter,
      version: current.version,
      confirmPages: true,
    }).expect(200);
    shorter.profile.headline.pt = 'Outro cargo';
    await save({ content: shorter, version: saved.body.version }).expect(200);
    await loadSeed(prisma);
  });

  it('deletes the link of a draft and keeps the link of a sent CV', async () => {
    const linkOf = async (a: CvApplication) =>
      (await prisma.cvApplication.findUniqueOrThrow({ where: { id: a.id } }))
        .linkId!;
    const draft = await create();
    const draftLink = await linkOf(draft);
    await send('delete', `${BASE}/${draft.id}`).expect(204);
    expect(
      await prisma.shortLink.findUnique({ where: { id: draftLink } }),
    ).toBeNull();

    const sent = await create();
    const sentLink = await linkOf(sent);
    await setStatus(sent, 'SENT').expect(200);
    await send('delete', `${BASE}/${sent.id}`).expect(204);
    expect(
      await prisma.shortLink.findUnique({ where: { id: sentLink } }),
    ).not.toBeNull();
  });

  it('still opens a job after its short link is deleted', async () => {
    const created = await create();
    const { linkId } = await prisma.cvApplication.findUniqueOrThrow({
      where: { id: created.id },
    });
    await send('delete', `/api/admin/links/${linkId}`).expect(204);
    await get(`${BASE}/${created.id}`).expect(200);
  });
});
