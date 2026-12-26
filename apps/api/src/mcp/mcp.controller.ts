import {
  All,
  Controller,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Request, Response } from 'express';
import { isLocalRequest } from '../common/local-network.js';
import { MediaStorage } from '../media/media-storage.js';
import { ImageUploadInterceptor, saveUpload } from '../media/media-upload.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { McpGuard } from './mcp.guard.js';
import { McpService } from './mcp.service.js';

@Controller('mcp')
@UseGuards(McpGuard)
export class McpController {
  private readonly storage: MediaStorage;
  private readonly handler: ReturnType<typeof toNodeHandler>;
  private readonly remoteHandler: ReturnType<typeof toNodeHandler>;

  constructor(mcp: McpService, prisma: PrismaService) {
    this.storage = new MediaStorage(prisma);
    this.handler = toNodeHandler(createMcpHandler(() => mcp.createServer()));
    this.remoteHandler = toNodeHandler(
      createMcpHandler(() => mcp.createRemoteServer()),
    );
  }

  @All()
  async handle(@Req() req: Request, @Res() res: Response) {
    const handler = isLocalRequest(req) ? this.handler : this.remoteHandler;
    await handler(req, res, req.body);
  }

  @Post('media')
  @UseInterceptors(ImageUploadInterceptor)
  upload(@UploadedFile() file: Express.Multer.File | undefined) {
    return saveUpload(this.storage, file);
  }
}
