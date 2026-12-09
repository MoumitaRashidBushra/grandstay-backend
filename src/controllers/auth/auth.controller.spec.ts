import { jest } from '@jest/globals';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

import { AccountLockedException } from '../../services/auth/auth.service.js';

// Jest loads @nestjs/throttler through require(), which cycles back into the
// ESM build of @nestjs/common. These tests construct the controller directly,
// so the rate-limit decorators only need to exist.
jest.unstable_mockModule('@nestjs/throttler', () => ({
  Throttle: () => () => undefined,
  ThrottlerGuard: class ThrottlerGuard {},
}));

const { AuthController } = await import('./auth.controller.js');

describe('AuthController', () => {
  const authServiceMock = {
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  };

  const resMock = {
    cookie: jest.fn(),
    setHeader: jest.fn(),
    clearCookie: jest.fn(),
  };

  const cookieOptions = {
    httpOnly: true,
    sameSite: process.env.VERCEL === '1' ? 'none' : 'strict',
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };

  let controller: AuthController;

  const originalEnv = {
    CORS_ORIGIN: process.env.CORS_ORIGIN,
    VERCEL: process.env.VERCEL,
  };

  function restoreEnv(): void {
    for (const key of ['CORS_ORIGIN', 'VERCEL'] as const) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  beforeEach(() => {
    jest.clearAllMocks();
    // Pin the origin so a trailing slash in the environment cannot fail these tests.
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    controller = new AuthController(authServiceMock as never);
  });

  afterEach(() => {
    restoreEnv();
  });

  describe('login', () => {
    const dto = { email: 'jane@example.com', password: 'secret' } as never;
    const request = { headers: { origin: 'http://localhost:5173' } } as never;

    it('sets the refresh cookie and omits the token from the body', async () => {
      authServiceMock.login.mockResolvedValue({
        accessToken: 'access',
        refreshToken: 'refresh',
        user: { id: '1' },
      });

      const result = await controller.login(request, dto, resMock as never);

      expect(resMock.cookie).toHaveBeenCalledWith(
        'refreshToken',
        'refresh',
        expect.objectContaining(cookieOptions),
      );
      expect(result).toEqual({ accessToken: 'access', user: { id: '1' } });
      expect(result).not.toHaveProperty('refreshToken');
    });

    it('sets a secure cross-site cookie on Vercel', async () => {
      process.env.VERCEL = '1';
      try {
        authServiceMock.login.mockResolvedValue({
          accessToken: 'access',
          refreshToken: 'refresh',
          user: { id: '1' },
        });

        await controller.login(request, dto, resMock as never);

        expect(resMock.cookie).toHaveBeenCalledWith(
          'refreshToken',
          'refresh',
          expect.objectContaining({
            secure: true,
            sameSite: 'none',
          }),
        );
      } finally {
        restoreEnv();
      }
    });

    it('accepts the browser origin when CORS_ORIGIN has a trailing slash', async () => {
      process.env.CORS_ORIGIN = 'http://localhost:5173/';
      authServiceMock.login.mockResolvedValue({
        accessToken: 'access',
        refreshToken: 'refresh',
        user: { id: '1' },
      });

      await expect(
        controller.login(request, dto, resMock as never),
      ).resolves.toEqual({ accessToken: 'access', user: { id: '1' } });
    });

    it('rejects login requests from an untrusted origin', async () => {
      const untrustedRequest = {
        headers: { origin: 'https://untrusted.example' },
      };

      await expect(
        controller.login(untrustedRequest as never, dto, resMock as never),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(authServiceMock.login).not.toHaveBeenCalled();
    });

    it('sets Retry-After and rethrows when the account is locked', async () => {
      const error = new AccountLockedException(30);
      authServiceMock.login.mockRejectedValue(error);

      await expect(
        controller.login(request, dto, resMock as never),
      ).rejects.toBe(error);

      expect(resMock.setHeader).toHaveBeenCalledWith('Retry-After', '30');
      expect(resMock.cookie).not.toHaveBeenCalled();
    });

    it('rethrows other errors without setting Retry-After', async () => {
      const error = new UnauthorizedException('Invalid email or password');
      authServiceMock.login.mockRejectedValue(error);

      await expect(
        controller.login(request, dto, resMock as never),
      ).rejects.toBe(error);

      expect(resMock.setHeader).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rotates the cookie and returns only the access token', async () => {
      authServiceMock.refresh.mockResolvedValue({
        accessToken: 'new-access',
        refreshToken: 'new-refresh',
      });
      const req = {
        headers: { origin: 'http://localhost:5173' },
        cookies: { refreshToken: 'old-refresh' },
      };

      const result = await controller.refresh(req as never, resMock as never);

      expect(authServiceMock.refresh).toHaveBeenCalledWith('old-refresh');
      expect(resMock.cookie).toHaveBeenCalledWith(
        'refreshToken',
        'new-refresh',
        expect.objectContaining(cookieOptions),
      );
      expect(result).toEqual({ accessToken: 'new-access' });
    });

    it('passes undefined when there are no cookies', async () => {
      authServiceMock.refresh.mockRejectedValue(
        new UnauthorizedException('Invalid refresh token'),
      );

      await expect(
        controller.refresh({} as never, resMock as never),
      ).rejects.toBeInstanceOf(UnauthorizedException);

      expect(authServiceMock.refresh).toHaveBeenCalledWith(undefined);
    });

    it('rejects refresh requests from an untrusted origin', async () => {
      const req = {
        headers: { origin: 'https://untrusted.example' },
        cookies: { refreshToken: 'old-refresh' },
      };

      await expect(
        controller.refresh(req as never, resMock as never),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(authServiceMock.refresh).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the token and clears the cookie', async () => {
      authServiceMock.logout.mockResolvedValue(undefined);
      const req = {
        headers: { origin: 'http://localhost:5173' },
        cookies: { refreshToken: 'refresh' },
      };

      const result = await controller.logout(req as never, resMock as never);

      expect(authServiceMock.logout).toHaveBeenCalledWith('refresh');
      expect(resMock.clearCookie).toHaveBeenCalledWith(
        'refreshToken',
        expect.objectContaining({
          httpOnly: true,
          sameSite: process.env.VERCEL === '1' ? 'none' : 'strict',
          path: '/api/v1/auth',
        }),
      );
      expect(result).toEqual({ message: 'Logged out successfully' });
    });

    it('still succeeds when there is no cookie', async () => {
      authServiceMock.logout.mockResolvedValue(undefined);

      const result = await controller.logout({} as never, resMock as never);

      expect(authServiceMock.logout).toHaveBeenCalledWith(undefined);
      expect(result).toEqual({ message: 'Logged out successfully' });
    });
  });
});