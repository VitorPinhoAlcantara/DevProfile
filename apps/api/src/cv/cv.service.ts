import { Injectable } from '@nestjs/common';
import type { CvReport, Locale, PortfolioContent } from '@devprofile/shared';
import { exportPortfolio } from '../content/export-portfolio.js';
import { LinksService } from '../links/links.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkCv } from './cv-checks.js';
import { buildCvData, type CvData, type CvLinker } from './cv-data.js';
import { renderCvDocx } from './cv-docx.js';
import { renderCvPdf } from './cv-renderer.js';

type Generated = {
  data: CvData;
  pdf: Buffer;
  pages: number;
  generatedAt: Date;
  docx?: Promise<Buffer>;
  report?: Promise<CvReport>;
};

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
    return this.reportOf(await this.generate(locale), locale);
  }

  async preview(
    content: PortfolioContent,
    locale: Locale,
    format: 'pdf' | 'docx',
  ) {
    const generated = await this.renderUnsaved(content, locale);
    return format === 'pdf' ? generated.pdf : renderCvDocx(generated.data);
  }

  async previewReport(content: PortfolioContent, locale: Locale) {
    return this.reportOf(await this.renderUnsaved(content, locale), locale);
  }

  private async renderUnsaved(content: PortfolioContent, locale: Locale) {
    const { linker } = await this.links.cvLinker(undefined, locale);
    return this.render(content, locale, linker);
  }

  private reportOf(generated: Generated, locale: Locale): Promise<CvReport> {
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

  async fileName(locale: Locale, extension: 'pdf' | 'docx') {
    const { data } = await this.generate(locale);
    const name = data.name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\s+/g, '-');
    return locale === 'en'
      ? `${name}-Resume-EN.${extension}`
      : `${name}-CV-PT.${extension}`;
  }

  private async generate(locale: Locale, link?: string): Promise<Generated> {
    const settings = await this.prisma.siteSettings.findUniqueOrThrow({
      where: { id: 1 },
    });
    const { slug, linker } = await this.links.cvLinker(link, locale);
    const key = `${settings.contentUpdatedAt.toISOString()}:${locale}:${slug ?? '-'}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const generated = this.render(
      await exportPortfolio(this.prisma),
      locale,
      linker,
    );

    // Only the current version is worth keeping.
    for (const old of this.cache.keys()) {
      if (!old.startsWith(settings.contentUpdatedAt.toISOString()))
        this.cache.delete(old);
    }
    this.cache.set(key, generated);
    return generated;
  }

  private render(
    content: PortfolioContent,
    locale: Locale,
    linker: CvLinker | undefined,
  ): Generated {
    const data = buildCvData(content, locale, linker);
    const { pdf, pages } = renderCvPdf(data);
    return { data, pdf, pages, generatedAt: new Date() };
  }
}
