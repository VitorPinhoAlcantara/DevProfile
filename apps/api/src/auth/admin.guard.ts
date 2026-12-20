import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ADMIN_HEADER } from '@devprofile/shared';
import { ApiException } from '../common/api.exception.js';
import type { User } from '../generated/prisma/client.js';
import { SESSION_COOKIE, SessionsService } from './sessions.service.js';

type AdminRequest = Request & {
  admin?: User;
  sessionToken?: string;
  apiTokenName?: string | null;
};

export const SessionOnly = Reflector.createDecorator<true>();

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Requires a valid session cookie. Writes also need the `X-DevProfile-Admin`
 * header: a cross-site form can't set custom headers and CORS is closed, so this
 * plus the SameSite cookie blocks CSRF.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionsService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const bearer = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    const token =
      bearer ??
      (req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE];
    const session = token ? await this.sessions.find(token) : null;
    if (!session || !token) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHENTICATED',
        'Faça login para continuar.',
      );
    }
    if (
      !bearer &&
      !SAFE_METHODS.has(req.method) &&
      req.headers[ADMIN_HEADER] !== '1'
    ) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'CSRF_HEADER_MISSING',
        `Requisições de escrita precisam do cabeçalho ${ADMIN_HEADER}.`,
      );
    }
    const sessionOnly = this.reflector.getAllAndOverride(SessionOnly, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (session.name !== null && sessionOnly) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'API_TOKEN_NOT_ALLOWED',
        'Tokens de API não podem mexer na conta. Use o painel.',
      );
    }
    req.admin = session.user;
    req.sessionToken = token;
    req.apiTokenName = session.name;
    return true;
  }
}

export const CurrentAdmin = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AdminRequest>().admin!,
);

export const SessionToken = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AdminRequest>().sessionToken!,
);

export const ApiTokenName = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AdminRequest>().apiTokenName ?? null,
);
