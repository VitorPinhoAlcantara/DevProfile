import { Injectable } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { portfolioSchema, portfolioSections } from '@devprofile/shared';
import {
  changeDetails,
  changedSections,
  ContentAdminService,
} from '../admin/content-admin.service.js';
import { SessionsService } from '../auth/sessions.service.js';
import { toMediaItem } from '../media/media-upload.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { applyPatch, patchOperationSchema } from './json-patch.js';

const INSTRUCTIONS = `Edita o conteúdo do portfólio. Leia a seção com ler_conteudo e envie só o que muda com editar_conteudo, usando a versão lida.
Toda edição é publicada na hora e pode ser revertida com desfazer. Textos têm pt e en: atualize os dois.
Para enviar uma imagem, faça POST multipart com o campo file em <endereço deste MCP>/media, com o mesmo cabeçalho Authorization. Use o ref devolvido em cover, photo ou no Markdown.`;

const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
});

@Injectable()
export class McpService {
  constructor(
    private readonly content: ContentAdminService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionsService,
  ) {}

  createServer() {
    const server = new McpServer(
      { name: 'devprofile', version: '1.0.0' },
      { instructions: INSTRUCTIONS },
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
      'editar_conteudo',
      {
        description:
          'Aplica operações JSON Patch (add, replace, remove) ao portfólio e publica no site. Os caminhos começam pela seção, como /projects/0/tagline/pt; use /- para acrescentar no fim de uma lista. As operações valem em ordem, e nada é salvo se alguma falhar.',
        inputSchema: z.object({
          versao: z.string().describe('A versão devolvida por ler_conteudo'),
          operacoes: z.array(patchOperationSchema).min(1),
        }),
        annotations: { destructiveHint: true },
      },
      async ({ versao, operacoes }) => {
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
        );
        return json({
          versao: saved.version,
          alterado: changed,
          detalhes: changeDetails(before, parsed.data),
        });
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

    return server;
  }
}
