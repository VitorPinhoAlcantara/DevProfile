import { timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { hashToken } from '../auth/crypto.js';
import { ApiException } from '../common/api.exception.js';
import { devOpenAdmin, isLocalRequest } from '../common/local-network.js';
import { isOwnerViaAccess } from './access-login.js';

const MIN_TOKEN_LENGTH = 32;
const REMOTE_PATH = '/api/mcp';

const sameToken = (a: string, b: string) =>
  timingSafeEqual(Buffer.from(hashToken(a)), Buffer.from(hashToken(b)));

@Injectable()
export class McpGuard implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    if (
      !isLocalRequest(req) &&
      req.headers.origin === undefined &&
      req.path === REMOTE_PATH &&
      (await isOwnerViaAccess(req))
    ) {
      return true;
    }

    const expected = process.env.MCP_TOKEN ?? '';
    const enabled = devOpenAdmin() || expected.length >= MIN_TOKEN_LENGTH;
    if (!enabled || !isLocalRequest(req) || req.headers.origin !== undefined) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'NOT_FOUND',
        'Rota não encontrada.',
      );
    }
    if (devOpenAdmin()) return true;

    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token || !sameToken(token, expected)) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHENTICATED',
        'Token do MCP ausente ou inválido.',
      );
    }
    return true;
  }
}
