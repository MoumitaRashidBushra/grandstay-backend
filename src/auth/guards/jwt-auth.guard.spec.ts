import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ForbiddenException,
  UnauthorizedException,
  type ExecutionContext,
} from '@nestjs/common';

import { JwtAuthGuard } from './jwt-auth.guard.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

describe('JwtAuthGuard', () => {
  const jwtMock = { verifyAsync: vi.fn() };
  const reflectorMock = { getAllAndOverride: vi.fn() };
  const handler = () => undefined;
  class TestClass {}

  const prismaMock = {
    user: { findUnique: vi.fn() },
    refreshToken: { findFirst: vi.fn() },
  };

  let guard: JwtAuthGuard;

  const makeContext = (request: Record<string, unknown>) =>
    ({
      getHandler: () => handler,
      getClass: () => TestClass,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  const withAuth = (authorization?: string) => ({
    headers: authorization ? { authorization } : {},
  });

  beforeEach(() => {
    vi.clearAllMocks();
    reflectorMock.getAllAndOverride.mockReturnValue(false);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 1n,
      email: 'a@b.c',
      role: 'ADMIN',
      isActive: true,
      mustResetPw: false,
    });
    prismaMock.refreshToken.findFirst.mockResolvedValue({ id: 9n });
    guard = new JwtAuthGuard(
      jwtMock as never,
      reflectorMock as never,
      prismaMock as never,
    );
  });

  it('skips the token check for @Public() routes', async () => {
    reflectorMock.getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(makeContext(withAuth()))).resolves.toBe(
      true,
    );

    expect(reflectorMock.getAllAndOverride).toHaveBeenCalledWith(
      IS_PUBLIC_KEY,
      [handler, TestClass],
    );
    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it.each([
    ['no Authorization header', undefined],
    ['a non-Bearer scheme', 'Basic abc123'],
    ['a Bearer header with no token', 'Bearer'],
  ])('rejects %s', async (_label, header) => {
    await expect(
      guard.canActivate(makeContext(withAuth(header))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it('rejects an invalid or expired token', async () => {
    jwtMock.verifyAsync.mockRejectedValue(new Error('jwt expired'));

    await expect(
      guard.canActivate(makeContext(withAuth('Bearer bad.token'))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it.each([
    ['sub', { email: 'a@b.c', role: 'ADMIN', sid: 'session-1' }],
    ['email', { sub: '1', role: 'ADMIN', sid: 'session-1' }],
    ['role', { sub: '1', email: 'a@b.c', sid: 'session-1' }],
    ['sid', { sub: '1', email: 'a@b.c', role: 'ADMIN' }],
  ])('rejects a token payload missing %s', async (_field, payload) => {
    jwtMock.verifyAsync.mockResolvedValue(payload);

    await expect(
      guard.canActivate(makeContext(withAuth('Bearer good.token'))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('attaches the account to the request and allows access', async () => {
    const payload = {
      sub: '1',
      email: 'a@b.c',
      role: 'ADMIN',
      sid: 'session-1',
    };
    jwtMock.verifyAsync.mockResolvedValue(payload);
    const request: Record<string, unknown> = withAuth('Bearer good.token');

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);

    expect(jwtMock.verifyAsync).toHaveBeenCalledWith('good.token');
    expect(prismaMock.refreshToken.findFirst).toHaveBeenCalledWith({
      where: {
        sessionId: 'session-1',
        userId: 1n,
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      select: { id: true },
    });
    expect(request.user).toEqual({
      sub: '1',
      email: 'a@b.c',
      role: 'ADMIN',
      sid: 'session-1',
    });
  });

  it('rejects an access token after its session is logged out', async () => {
    jwtMock.verifyAsync.mockResolvedValue({
      sub: '1',
      email: 'a@b.c',
      role: 'ADMIN',
      sid: 'session-1',
    });
    prismaMock.refreshToken.findFirst.mockResolvedValue(null);

    await expect(
      guard.canActivate(makeContext(withAuth('Bearer good.token'))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a token for a deactivated account', async () => {
    jwtMock.verifyAsync.mockResolvedValue({
      sub: '1',
      email: 'a@b.c',
      role: 'ADMIN',
      sid: 'session-1',
    });
    prismaMock.user.findUnique.mockResolvedValue({
      id: 1n,
      email: 'a@b.c',
      role: 'ADMIN',
      isActive: false,
      mustResetPw: false,
    });

    await expect(
      guard.canActivate(makeContext(withAuth('Bearer good.token'))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('blocks other routes until a temporary password is changed', async () => {
    jwtMock.verifyAsync.mockResolvedValue({
      sub: '1',
      email: 'a@b.c',
      role: 'RECEPTIONIST',
      sid: 'session-1',
    });
    prismaMock.user.findUnique.mockResolvedValue({
      id: 1n,
      email: 'a@b.c',
      role: 'RECEPTIONIST',
      isActive: true,
      mustResetPw: true,
    });

    await expect(
      guard.canActivate(makeContext(withAuth('Bearer good.token'))),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
