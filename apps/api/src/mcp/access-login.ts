import { Logger } from '@nestjs/common';
import type { Request } from 'express';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const logger = new Logger('McpAccess');
let keys: ReturnType<typeof createRemoteJWKSet> | undefined;

export async function isOwnerViaAccess(req: Request) {
  const issuer = process.env.MCP_ACCESS_ISSUER;
  const audience = process.env.MCP_ACCESS_AUD;
  const owner = process.env.MCP_ACCESS_EMAIL?.toLowerCase();
  const token = req.get('cf-access-jwt-assertion');
  if (!issuer || !audience || !owner || !token) return false;

  try {
    keys ??= createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'email'],
    });
    return (
      typeof payload.email === 'string' && payload.email.toLowerCase() === owner
    );
  } catch (error) {
    logger.warn(`Login do Access recusado: ${(error as Error).message}`);
    return false;
  }
}
