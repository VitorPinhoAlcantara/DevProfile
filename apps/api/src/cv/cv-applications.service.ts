import { randomBytes } from 'node:crypto';
import { extractText } from 'unpdf';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CreateCvApplication,
  CV_TARGET_PAGES,
  type CvApplication,
  type CvApplicationStatusInput,
  type CvApplicationSummary,
  type CvDocument,
  cvDocumentSchema,
  type UpdateCvApplication,
} from '@devprofile/shared';
import { ApiException } from '../common/api.exception.js';
import { exportPortfolio } from '../content/export-portfolio.js';
import type { Prisma } from '../generated/prisma/client.js';
import { linkerFor } from '../links/links.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkCv } from './cv-checks.js';
import { buildCvDocument, toCvData, toKey } from './cv-data.js';
import { renderCvDocx } from './cv-docx.js';
import { cvPagesError } from './cv-pages.js';
import { renderCvPdf } from './cv-renderer.js';
import { cvFileName, type CvFormat } from './cv.service.js';

const withoutFiles = {
  include: { link: true },
  omit: { sentPdf: true, sentDocx: true },
} as const;
type Row = Prisma.CvApplicationGetPayload<typeof withoutFiles>;

const documentOf = (row: Pick<Row, 'document'>) =>
  cvDocumentSchema.parse(row.document);

const toSummary = (row: Row): CvApplicationSummary => ({
  id: row.id,
  company: row.company,
  role: row.role,
  jobUrl: row.jobUrl,
  status: row.status,
  lang: (row.document as CvDocument).lang === 'en' ? 'en' : 'pt-BR',
  clicks: row.link?.clicks ?? 0,
  sentAt: row.sentAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  version: row.updatedAt.toISOString(),
});

const conflict = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'VERSION_CONFLICT',
    'Este currículo foi alterado em outra aba ou sessão. Recarregue para ver a versão atual.',
  );
const locked = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'CV_LOCKED',
    'Este currículo já foi enviado e não muda mais. Duplique a vaga para fazer outra versão.',
  );

@Injectable()
export class CvApplicationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.cvApplication.findMany({
      ...withoutFiles,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toSummary);
  }

  async read(id: string): Promise<CvApplication> {
    const row = await this.find(id);
    const data = this.dataOf(row);
    const pdf = (await this.sentFile(row, 'pdf')) ?? renderCvPdf(data).pdf;
    const { totalPages: pages } = await extractText(new Uint8Array(pdf));
    const checks = await checkCv(pdf, pages, data);
    const summary = toSummary(row);
    return {
      ...summary,
      description: row.description,
      notes: row.notes,
      document: documentOf(row),
      report: {
        locale: summary.lang,
        pages,
        generatedAt: (row.sentAt ?? new Date()).toISOString(),
        checks,
      },
    };
  }

  async create(input: CreateCvApplication) {
    const { lang, copyFrom, ...job } = input;
    const document = copyFrom
      ? documentOf(await this.find(copyFrom))
      : cvDocumentSchema.parse(
          buildCvDocument(await exportPortfolio(this.prisma), lang),
        );
    const source = toKey(job.company).slice(0, 40) || 'vaga';
    const { id } = await this.prisma.cvApplication.create({
      data: {
        ...job,
        document,
        link: {
          create: {
            slug: `${source}-${randomBytes(4).toString('hex')}`,
            source,
            medium: 'curriculo',
            campaign: toKey(job.role).slice(0, 60) || null,
            note: `Currículo da vaga ${job.role}, ${job.company}`.slice(0, 200),
          },
        },
      },
    });
    return this.read(id);
  }

  async update(id: string, { version, document, ...job }: UpdateCvApplication) {
    const row = await this.find(id);
    if (
      row.status !== 'DRAFT' &&
      JSON.stringify(document) !== JSON.stringify(documentOf(row))
    )
      throw locked();
    await this.write(row, version, {
      ...job,
      ...(row.status === 'DRAFT' && { document }),
    });
    return this.read(id);
  }

  async setStatus(
    id: string,
    { status, version, confirmPages }: CvApplicationStatusInput,
  ) {
    const row = await this.find(id);
    if (row.status === status) return this.read(id);
    if (status === 'DRAFT') throw locked();
    if (row.status !== 'DRAFT') {
      await this.write(row, version, { status });
      return this.read(id);
    }

    const data = this.dataOf(row);
    const { pdf, pages } = renderCvPdf(data);
    if (pages !== CV_TARGET_PAGES && !confirmPages)
      throw cvPagesError([{ lang: data.lang, pages }]);
    await this.write(row, version, {
      status,
      sentAt: new Date(),
      sentPdf: new Uint8Array(pdf),
      sentDocx: new Uint8Array(await renderCvDocx(data)),
    });
    return this.read(id);
  }

  async remove(id: string) {
    const row = await this.find(id);
    await this.prisma.$transaction([
      this.prisma.cvApplication.delete({ where: { id } }),
      ...(row.linkId && row.status === 'DRAFT'
        ? [this.prisma.shortLink.deleteMany({ where: { id: row.linkId } })]
        : []),
    ]);
  }

  async file(id: string, format: CvFormat) {
    const row = await this.find(id);
    const data = this.dataOf(row);
    const file =
      (await this.sentFile(row, format)) ??
      (format === 'pdf' ? renderCvPdf(data).pdf : await renderCvDocx(data));
    return { file, name: cvFileName(data, format) };
  }

  private dataOf(row: Row) {
    const document = documentOf(row);
    return toCvData(
      document,
      row.link ? linkerFor(row.link.slug, document.lang) : undefined,
    );
  }

  private async sentFile(row: Row, format: CvFormat) {
    if (row.status === 'DRAFT') return null;
    const files = await this.prisma.cvApplication.findUniqueOrThrow({
      where: { id: row.id },
      select: { sentPdf: true, sentDocx: true },
    });
    return format === 'pdf' ? files.sentPdf : files.sentDocx;
  }

  private async find(id: string): Promise<Row> {
    const row = await this.prisma.cvApplication.findUnique({
      ...withoutFiles,
      where: { id },
    });
    if (!row)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Vaga não encontrada.',
      );
    return row;
  }

  private async write(
    row: Row,
    version: string,
    data: Prisma.CvApplicationUncheckedUpdateManyInput,
  ) {
    if (row.updatedAt.toISOString() !== version) throw conflict();
    const { count } = await this.prisma.cvApplication.updateMany({
      where: { id: row.id, updatedAt: row.updatedAt },
      data,
    });
    if (count === 0) throw conflict();
  }
}
