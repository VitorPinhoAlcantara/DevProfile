import { randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiException } from '../common/api.exception.js';
import { devOpenAdmin } from '../common/local-network.js';
import type { User } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, hashToken, newSessionToken } from './crypto.js';

export const SESSION_COOKIE = 'dp_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
// lastSeenAt is informative only, so it is refreshed at most every few minutes.
const TOUCH_EVERY_MS = 5 * 60 * 1000;

const DEV_ADMIN_EMAIL = 'dev@example.com';

export type SessionOrigin = { ip: string | null; userAgent: string | null };

@Injectable()
export class SessionsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, origin: SessionOrigin) {
    const token = newSessionToken();
    await this.prisma.session.create({
      data: {
        tokenHash: hashToken(token),
        userId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
        ip: origin.ip,
        userAgent: origin.userAgent?.slice(0, 500) ?? null,
      },
    });
    return token;
  }

  async findUser(token: string): Promise<User | null> {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session) return null;
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.prisma.session.delete({ where: { id: session.id } });
      return null;
    }
    if (Date.now() - session.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { lastSeenAt: new Date() },
      });
    }
    return session.user;
  }

  private findOwner() {
    return this.prisma.user.findFirst({ orderBy: { createdAt: 'asc' } });
  }

  async devAdmin(): Promise<User> {
    const owner = await this.findOwner();
    if (owner) return owner;
    await this.prisma.user.createMany({
      data: {
        email: DEV_ADMIN_EMAIL,
        passwordHash: await hashPassword(randomUUID()),
      },
      skipDuplicates: true,
    });
    return this.prisma.user.findUniqueOrThrow({
      where: { email: DEV_ADMIN_EMAIL },
    });
  }

  async owner(): Promise<User> {
    const owner = devOpenAdmin()
      ? await this.devAdmin()
      : await this.findOwner();
    if (!owner) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'NO_ADMIN',
        'Crie o admin antes de editar o conteúdo.',
      );
    }
    return owner;
  }

  async revoke(token: string) {
    await this.prisma.session.deleteMany({
      where: { tokenHash: hashToken(token) },
    });
  }

  async revokeOthers(userId: string, keepToken: string) {
    await this.prisma.session.deleteMany({
      where: { userId, NOT: { tokenHash: hashToken(keepToken) } },
    });
  }
}
