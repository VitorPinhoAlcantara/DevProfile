import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  createCvApplicationSchema,
  type CvApplication,
  portfolioSchema,
  portfolioSections,
  updateCvApplicationSchema,
} from '@devprofile/shared';
import {
  changeDetails,
  changedSections,
  ContentAdminService,
} from '../admin/content-admin.service.js';
import { SessionsService } from '../auth/sessions.service.js';
import { CvApplicationsService } from '../cv/cv-applications.service.js';
import { toMediaItem } from '../media/media-upload.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { applyPatch, patchOperationSchema } from './json-patch.js';

const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
});

const CV_INSTRUCTIONS = `Currículo por vaga: criar_curriculo_vaga copia o currículo padrão para uma vaga, e editar_curriculo_vaga muda só essa cópia, sem afetar o site. Compare com a descrição da vaga, ligue ou desligue itens com show, reordene e reescreva os textos. Use apenas fatos que já estão no conteúdo: não invente experiência, número ou tecnologia. O alvo são duas páginas; as respostas trazem o total e a checklist. Marcar como enviado é feito pelo dono, no admin.`;

const INSTRUCTIONS = `Edita o conteúdo do portfólio. Leia a seção com ler_conteudo e envie só o que muda com editar_conteudo, usando a versão lida.
Toda edição é publicada na hora e pode ser revertida com desfazer. Textos têm pt e en: atualize os dois.
Para enviar uma imagem, faça POST multipart com o campo file em <endereço deste MCP>/media, com o mesmo cabeçalho Authorization. Use o ref devolvido em cover, photo ou no Markdown.

${CV_INSTRUCTIONS}`;

const REMOTE_INSTRUCTIONS = `Lê o conteúdo do portfólio e prepara currículos por vaga. Publicar no site, desfazer e enviar imagens só funcionam na rede local.

${CV_INSTRUCTIONS}`;

const applicationJson = (application: CvApplication) => json(application);

@Injectable()
export class McpService {
  constructor(
    private readonly content: ContentAdminService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
    private readonly applications: CvApplicationsService,
  ) {}

  createServer() {
    const server = this.createBaseServer(INSTRUCTIONS);

    server.registerTool(
      'editar_conteudo',
      {
        description:
          'Aplica operações JSON Patch (add, replace, remove) ao portfólio e publica no site. Os caminhos começam pela seção, como /projects/0/tagline/pt; use /- para acrescentar no fim de uma lista. As operações valem em ordem, e nada é salvo se alguma falhar.',
        inputSchema: z.object({
          versao: z.string().describe('A versão devolvida por ler_conteudo'),
          operacoes: z.array(patchOperationSchema).min(1),
          confirmar_paginas: z
            .boolean()
            .default(false)
            .describe(
              'Salva mesmo se o currículo sair de duas páginas. Só use depois que o usuário confirmar.',
            ),
        }),
        annotations: { destructiveHint: true },
      },
      async ({ versao, operacoes, confirmar_paginas }) => {
        const { content } = await this.content.read();
        const before = portfolioSchema.parse(content);
        const parsed = portfolioSchema.safeParse(applyPatch(before, operacoes));
        if (!parsed.success) {
          throw new Error(
            `Conteúdo inválido, nada foi salvo:\n${z.prettifyError(parsed.error)}`,
          );
        }
        const changed = changedSections(before, parsed.data);
        if (changed.length === 0) {
          throw new Error('As operações não mudam nada no conteúdo.');
        }
        const saved = await this.content.save(
          parsed.data,
          versao,
          await this.sessions.owner(),
          { confirmPages: confirmar_paginas },
        );
        return json({
          versao: saved.version,
          alterado: changed,
          detalhes: changeDetails(before, parsed.data),
        });
      },
    );

    server.registerTool(
      'desfazer',
      {
        description:
          'Volta todo o conteúdo para como estava antes de uma alteração do histórico. As alterações feitas depois dela também são desfeitas.',
        inputSchema: z.object({ id: z.uuid() }),
        annotations: { destructiveHint: true },
      },
      async ({ id }) => {
        const saved = await this.content.restore(
          id,
          await this.sessions.owner(),
        );
        return json({ versao: saved.version });
      },
    );

    return server;
  }

  createRemoteServer() {
    return this.createBaseServer(REMOTE_INSTRUCTIONS);
  }

  private createBaseServer(instructions: string) {
    const server = new McpServer(
      { name: 'devprofile', version: '1.0.0' },
      { instructions },
    );

    server.registerTool(
      'ler_conteudo',
      {
        description:
          'Lê uma seção do portfólio nos dois idiomas e a versão atual, exigida por editar_conteudo.',
        inputSchema: z.object({ secao: z.enum(portfolioSections) }),
        annotations: { readOnlyHint: true },
      },
      async ({ secao }) => {
        const { content, version } = await this.content.read();
        return json({ versao: version, [secao]: content[secao] });
      },
    );

    server.registerTool(
      'historico',
      {
        description:
          'Lista as últimas alterações do conteúdo, da mais recente para a mais antiga.',
        inputSchema: z.object({
          limite: z.number().int().min(1).max(50).default(10),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ limite }) => json(await this.content.history(limite)),
    );

    server.registerTool(
      'listar_imagens',
      {
        description:
          'Lista as imagens da biblioteca, com o ref usado no conteúdo.',
        annotations: { readOnlyHint: true },
      },
      async () => {
        const media = await this.prisma.media.findMany({
          orderBy: { createdAt: 'desc' },
        });
        return json(media.map(toMediaItem));
      },
    );

    server.registerTool(
      'listar_curriculos_vagas',
      {
        description:
          'Lista os currículos feitos para vagas, com a situação e os cliques de cada um.',
        annotations: { readOnlyHint: true },
      },
      async () => json(await this.applications.list()),
    );

    server.registerTool(
      'ler_curriculo_vaga',
      {
        description:
          'Lê um currículo de vaga: descrição da vaga, documento, versão, páginas e checklist.',
        inputSchema: z.object({ id: z.uuid() }),
        annotations: { readOnlyHint: true },
      },
      async ({ id }) => applicationJson(await this.applications.read(id)),
    );

    server.registerTool(
      'criar_curriculo_vaga',
      {
        description:
          'Cria um rascunho de currículo para uma vaga a partir do currículo padrão, ou de outra vaga com copyFrom.',
        inputSchema: createCvApplicationSchema,
      },
      async (input) => applicationJson(await this.applications.create(input)),
    );

    server.registerTool(
      'editar_curriculo_vaga',
      {
        description:
          'Aplica operações JSON Patch a um rascunho de currículo de vaga. Os caminhos começam por company, role, jobUrl, description, notes ou document, como /document/projects/0/show. Nada é salvo se alguma operação falhar.',
        inputSchema: z.object({
          id: z.uuid(),
          versao: z.string().describe('A versão devolvida pela leitura'),
          operacoes: z.array(patchOperationSchema).min(1),
        }),
      },
      async ({ id, versao, operacoes }) => {
        const { company, role, jobUrl, description, notes, document } =
          await this.applications.read(id);
        const parsed = updateCvApplicationSchema.safeParse({
          ...applyPatch(
            { company, role, jobUrl, description, notes, document },
            operacoes,
          ),
          version: versao,
        });
        if (!parsed.success) {
          throw new Error(
            `Currículo inválido, nada foi salvo:\n${z.prettifyError(parsed.error)}`,
          );
        }
        return applicationJson(await this.applications.update(id, parsed.data));
      },
    );

    return server;
  }
}
