import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import {
  apiErrorSchema,
  cvPreviewInputSchema,
  cvReportSchema,
  localeSchema,
  type PortfolioContent,
} from '@devprofile/shared';
import { AdminGuard } from '../auth/admin.guard.js';
import { ApiRoute } from '../common/api-route.decorator.js';
import { ValidBody, ValidQuery } from '../common/validation.js';
import { CvService } from './cv.service.js';

const cvQuerySchema = z
  .object({
    lang: localeSchema
      .default('pt-BR')
      .meta({ description: 'Idioma do currículo' }),
    format: z
      .enum(['pdf', 'docx'])
      .default('pdf')
      .meta({ description: 'PDF ou Word (.docx)' }),
    inline: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true')
      .meta({ description: 'Abrir no navegador em vez de baixar' }),
    link: z.string().max(60).optional().meta({
      description:
        'Slug de um link curto: os links do currículo passam por ele (padrão: `curriculo`)',
    }),
  })
  .meta({ id: 'CvQuery' });

const previewQuerySchema = z
  .object({
    lang: localeSchema.default('pt-BR'),
    format: z.enum(['pdf', 'docx']).default('pdf'),
  })
  .meta({ id: 'CvPreviewQuery' });

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

@Controller()
export class CvController {
  constructor(private readonly cv: CvService) {}

  @Get('v1/cv')
  @ApiRoute({
    summary: 'Currículo (PDF ou Word)',
    description:
      'Gerado na hora a partir do mesmo conteúdo do site, com Typst. Uma página, coluna única, sem foto: o formato que os sistemas de triagem leem melhor.',
    tags: ['Currículo'],
    responses: {
      200: { description: 'O arquivo do currículo' },
      400: { description: 'Parâmetros inválidos', schema: apiErrorSchema },
    },
  })
  async download(
    @ValidQuery(cvQuerySchema) query: z.infer<typeof cvQuerySchema>,
    @Res() res: Response,
  ) {
    const file =
      query.format === 'pdf'
        ? await this.cv.pdf(query.lang, query.link)
        : await this.cv.docx(query.lang, query.link);
    const name = await this.cv.fileName(query.lang, query.format);
    res.setHeader('Content-Type', MIME[query.format]);
    res.setHeader(
      'Content-Disposition',
      `${query.inline ? 'inline' : 'attachment'}; filename="${name}"`,
    );
    // Always revalidated (ETag), so a download right after a save is up to date.
    res.setHeader('Cache-Control', 'no-cache');
    res.send(file);
  }

  @Get('admin/cv/report')
  @UseGuards(AdminGuard)
  @ApiRoute({
    summary: 'Checklist de qualidade do currículo',
    description:
      'Lê o PDF gerado como um sistema de triagem leria: páginas, texto extraído, acentos, dados pessoais e qualidade dos bullets.',
    tags: ['Admin · Currículo'],
    responses: {
      200: {
        description: 'Resultado das verificações',
        schema: cvReportSchema,
      },
      401: { description: 'Sem sessão válida', schema: apiErrorSchema },
    },
  })
  report(
    @ValidQuery(z.object({ lang: localeSchema.default('pt-BR') }))
    { lang }: { lang: 'pt-BR' | 'en' },
  ) {
    return this.cv.report(lang);
  }

  @Post('admin/cv/preview')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminGuard)
  @ApiRoute({
    summary: 'Prévia do currículo sem salvar',
    description:
      'Gera o PDF ou o Word a partir do conteúdo enviado no corpo (o mesmo formato de `GET /admin/content`), sem salvar nada.',
    tags: ['Admin · Currículo'],
    responses: {
      200: { description: 'O arquivo do currículo' },
      400: { description: 'Conteúdo inválido', schema: apiErrorSchema },
      401: { description: 'Sem sessão válida', schema: apiErrorSchema },
    },
  })
  async preview(
    @ValidQuery(previewQuerySchema)
    { lang, format }: z.infer<typeof previewQuerySchema>,
    @ValidBody(cvPreviewInputSchema) { content }: { content: PortfolioContent },
    @Res() res: Response,
  ) {
    const file = await this.cv.preview(content, lang, format);
    res.setHeader('Content-Type', MIME[format]);
    res.setHeader('Cache-Control', 'no-store');
    res.send(file);
  }

  @Post('admin/cv/preview/report')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AdminGuard)
  @ApiRoute({
    summary: 'Checklist do currículo sem salvar',
    description:
      'Roda o checklist de qualidade no currículo gerado a partir do conteúdo enviado no corpo, sem salvar nada. Serve para comparar versões antes de publicar.',
    tags: ['Admin · Currículo'],
    responses: {
      200: {
        description: 'Resultado das verificações',
        schema: cvReportSchema,
      },
      400: { description: 'Conteúdo inválido', schema: apiErrorSchema },
      401: { description: 'Sem sessão válida', schema: apiErrorSchema },
    },
  })
  previewReport(
    @ValidQuery(z.object({ lang: localeSchema.default('pt-BR') }))
    { lang }: { lang: 'pt-BR' | 'en' },
    @ValidBody(cvPreviewInputSchema) { content }: { content: PortfolioContent },
  ) {
    return this.cv.previewReport(content, lang);
  }
}
