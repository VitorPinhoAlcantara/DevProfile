import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import {
  apiErrorSchema,
  type CreateCvApplication,
  createCvApplicationSchema,
  cvApplicationSchema,
  type CvApplicationStatusInput,
  cvApplicationStatusInputSchema,
  cvApplicationSummarySchema,
  type UpdateCvApplication,
  updateCvApplicationSchema,
} from '@devprofile/shared';
import { AdminGuard } from '../auth/admin.guard.js';
import { ApiRoute } from '../common/api-route.decorator.js';
import { ValidBody, ValidParams, ValidQuery } from '../common/validation.js';
import { CvApplicationsService } from './cv-applications.service.js';
import { sendCvFile } from './send-cv-file.js';

const idParams = z.object({ id: z.uuid() });
const fileQuery = z.object({
  format: z.enum(['pdf', 'docx']).default('pdf'),
  inline: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

const tags = ['Admin · Currículo por vaga'];
const full = {
  description: 'A vaga e o currículo',
  schema: cvApplicationSchema,
};
const unauthorized = {
  description: 'Sem sessão válida',
  schema: apiErrorSchema,
};
const notFound = { description: 'Não encontrado', schema: apiErrorSchema };
const conflict = {
  description:
    'Versão desatualizada, currículo já enviado ou fora de duas páginas',
  schema: apiErrorSchema,
};

@Controller('admin/cv/applications')
@UseGuards(AdminGuard)
export class CvApplicationsController {
  constructor(private readonly applications: CvApplicationsService) {}

  @Get()
  @ApiRoute({
    summary: 'Listar currículos por vaga',
    tags,
    responses: {
      200: {
        description: 'Do mais novo ao mais antigo',
        schema: cvApplicationSummarySchema.array(),
      },
      401: unauthorized,
    },
  })
  list() {
    return this.applications.list();
  }

  @Post()
  @ApiRoute({
    summary: 'Criar currículo para uma vaga',
    description:
      'Copia o currículo padrão, ou o de outra vaga com `copyFrom`, e cria um link curto próprio.',
    tags,
    responses: { 201: full, 401: unauthorized, 404: notFound },
  })
  create(@ValidBody(createCvApplicationSchema) input: CreateCvApplication) {
    return this.applications.create(input);
  }

  @Get(':id')
  @ApiRoute({
    summary: 'Ler o currículo de uma vaga',
    tags,
    responses: { 200: full, 401: unauthorized, 404: notFound },
  })
  read(@ValidParams(idParams) { id }: z.infer<typeof idParams>) {
    return this.applications.read(id);
  }

  @Put(':id')
  @ApiRoute({
    summary: 'Salvar o currículo de uma vaga',
    description:
      'Depois do envio, só os dados da vaga podem mudar; mudar o documento responde 409 `CV_LOCKED`.',
    tags,
    responses: {
      200: full,
      401: unauthorized,
      404: notFound,
      409: conflict,
    },
  })
  update(
    @ValidParams(idParams) { id }: z.infer<typeof idParams>,
    @ValidBody(updateCvApplicationSchema) input: UpdateCvApplication,
  ) {
    return this.applications.update(id, input);
  }

  @Post(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiRoute({
    summary: 'Mudar a situação da vaga',
    description:
      'Ao sair de rascunho, guarda o PDF e o Word exatos. Responde 409 `CV_PAGES` se não forem duas páginas e `confirmPages` não vier.',
    tags,
    responses: {
      200: full,
      401: unauthorized,
      404: notFound,
      409: conflict,
    },
  })
  setStatus(
    @ValidParams(idParams) { id }: z.infer<typeof idParams>,
    @ValidBody(cvApplicationStatusInputSchema) input: CvApplicationStatusInput,
  ) {
    return this.applications.setStatus(id, input);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiRoute({
    summary: 'Apagar uma vaga',
    description:
      'Apaga também os arquivos guardados. O link curto só é apagado se o currículo nunca foi enviado.',
    tags,
    responses: {
      204: { description: 'Vaga apagada' },
      401: unauthorized,
      404: notFound,
    },
  })
  async remove(@ValidParams(idParams) { id }: z.infer<typeof idParams>) {
    await this.applications.remove(id);
  }

  @Get(':id/file')
  @ApiRoute({
    summary: 'Baixar o currículo de uma vaga',
    description: 'Depois do envio, devolve sempre o arquivo guardado.',
    tags,
    responses: {
      200: { description: 'PDF ou Word' },
      401: unauthorized,
      404: notFound,
    },
  })
  async file(
    @ValidParams(idParams) { id }: z.infer<typeof idParams>,
    @ValidQuery(fileQuery) { format, inline }: z.infer<typeof fileQuery>,
    @Res() res: Response,
  ) {
    const { file, name } = await this.applications.file(id, format);
    res.setHeader('Cache-Control', 'no-store');
    sendCvFile(res, file, format, name, inline);
  }
}
