import { Injectable } from '@nestjs/common';
import type { CvReport, Locale } from '@devprofile/shared';
import { exportPortfolio } from '../content/export-portfolio.js';
import { LinksService } from '../links/links.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkCv } from './cv-checks.js';
import { buildCvData, type CvData } from './cv-data.js';
import { renderCvDocx } from './cv-docx.js';
import { renderCvPdf } from './cv-renderer.js';

export type CvFormat = 'pdf' | 'docx';

type Generated = {
  data: CvData;
  pdf: Buffer;
  pages: number;
  generatedAt: Date;
  docx?: Promise<Buffer>;
  report?: Promise<CvReport>;
};

export function cvFileName(
  { name, lang }: Pick<CvData, 'name' | 'lang'>,
  extension: CvFormat,
) {
  const safe = name
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-');
  return lang === 'en'
    ? `${safe}-Resume-EN.${extension}`
    : `${safe}-CV-PT.${extension}`;
}

/**
 * Generates the CV from the current content. Results are cached per content
 * version, so the first request after an admin save rebuilds it (a few ms) and
 * every other request is served from memory.
 */
@Injectable()
export class CvService {
  private cache = new Map<string, Generated>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly links: LinksService,
  ) {}

  async pdf(locale: Locale, link?: string) {
    return (await this.generate(locale, link)).pdf;
  }

  async docx(locale: Locale, link?: string) {
    const generated = await this.generate(locale, link);
    generated.docx ??= renderCvDocx(generated.data);
    return generated.docx;
  }

  async report(locale: Locale): Promise<CvReport> {
    const generated = await this.generate(locale);
    generated.report ??= checkCv(
      generated.pdf,
      generated.pages,
      generated.data,
    ).then((checks) => ({
      locale,
      pages: generated.pages,
      generatedAt: generated.generatedAt.toISOString(),
      checks,
    }));
    return generated.report;
  }

  async fileName(locale: Locale, extension: CvFormat) {
    const { data } = await this.generate(locale);
    return cvFileName(data, extension);
  }

  private async generate(locale: Locale, link?: string): Promise<Generated> {
    const settings = await this.prisma.siteSettings.findUniqueOrThrow({
      where: { id: 1 },
    });
    const { slug, linker } = await this.links.cvLinker(link, locale);
    const key = `${settings.contentUpdatedAt.toISOString()}:${locale}:${slug ?? '-'}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const data = buildCvData(
      await exportPortfolio(this.prisma),
      locale,
      linker,
    );
    const { pdf, pages } = renderCvPdf(data);
    const generated: Generated = { data, pdf, pages, generatedAt: new Date() };

    // Only the current version is worth keeping.
    for (const old of this.cache.keys()) {
      if (!old.startsWith(settings.contentUpdatedAt.toISOString()))
        this.cache.delete(old);
    }
    this.cache.set(key, generated);
    return generated;
  }
}
