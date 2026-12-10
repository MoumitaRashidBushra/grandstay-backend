import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { UnauthorizedException } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service.js';
import type { JwtService } from '@nestjs/jwt';

jest.unstable_mockModule('argon2', () => ({
  verify: jest.fn(),
  hash: jest.fn().mockResolvedValue('argon-hash'),
  argon2id: 2,
}));

const argon2 = await import('argon2');
const {
  AccountInactiveException,
  AccountLockedException,
  AuthService,
} = await import('../services/auth/auth.service.js');


describe('AuthService', () => {
  let authService: AuthService;
  let prisma: any;
  let jwtService: any;

  const mockUser = {
    id: BigInt(1),
    email: 'customer@example.com',
    fullName: 'Test Customer',
    passwordHash: 'hashed-password',
    role: 'CUSTOMER',
    isActive: true,
    mustResetPw: false,
    failedLogins: 0,
    lockedUntil: null,
    lastFailedLoginAt: null,
    failedLoginWindowStartedAt: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      $executeRaw: jest.fn(),
      $transaction: jest.fn(),
    };

    jwtService = {
      signAsync: jest.fn().mockResolvedValue('mock-access-token'),
    };

    authService = new AuthService(
      prisma as PrismaService,
      jwtService as JwtService,
    );
  });

  describe('register', () => {
    const registration = {
      fullName: 'Test Customer',
      email: 'customer@example.com',
      mobile: '01712345678',
      password: 'Password123',
    };

    it('rejects an email that is already registered before hashing or creating', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: BigInt(1) });

      await expect(authService.register(registration)).rejects.toMatchObject({
        response: {
          code: 'EMAIL_TAKEN',
          message: 'Email is already registered',
        },
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: registration.email },
        select: { id: true },
      });
      expect(argon2.hash).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects a mobile number already used by another account', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: BigInt(2) });

      await expect(authService.register(registration)).rejects.toMatchObject({
        response: {
          code: 'MOBILE_TAKEN',
          message: 'Mobile number is already registered',
        },
      });

      expect(prisma.user.findUnique).toHaveBeenNthCalledWith(2, {
        where: { mobile: registration.mobile },
        select: { id: true },
      });
      expect(argon2.hash).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });

  describe('login', () => {
    it('should successfully log in an active user', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      jest.mocked(argon2.verify).mockResolvedValue(true);
      prisma.user.update.mockResolvedValue({});
      prisma.refreshToken.create.mockResolvedValue({});

      const result = await authService.login({
        email: ' CUSTOMER@EXAMPLE.COM ',
        password: 'correct-password',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'customer@example.com' },
      });

      expect(result.accessToken).toBe('mock-access-token');
      expect(result.refreshToken).toBeDefined();
      expect(result.user.email).toBe(mockUser.email);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: mockUser.id },
        data: {
          failedLogins: 0,
          lockedUntil: null,
          lastFailedLoginAt: null,
          failedLoginWindowStartedAt: null,
        },
      });

      expect(prisma.refreshToken.create).toHaveBeenCalled();
      const createdSessionId =
        prisma.refreshToken.create.mock.calls[0][0].data.sessionId;
      expect(createdSessionId).toEqual(expect.any(String));
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: mockUser.id.toString(),
          email: mockUser.email,
          role: mockUser.role,
          sid: createdSessionId,
        }),
      );
    });

    it('should reject an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.login({
          email: 'unknown@example.com',
          password: 'password',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('tells a deactivated user only after the password is correct', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        isActive: false,
      });
      jest.mocked(argon2.verify).mockResolvedValue(true);

      await expect(
        authService.login({
          email: mockUser.email,
          password: 'password',
        }),
      ).rejects.toBeInstanceOf(AccountInactiveException);
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('returns the normal login error when a deactivated user types the wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        isActive: false,
      });
      jest.mocked(argon2.verify).mockResolvedValue(false);

      await expect(
        authService.login({
          email: mockUser.email,
          password: 'wrong-password',
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(prisma.$executeRaw).toHaveBeenCalled();
    });

    it('should reject a currently locked account even when the password is correct', async () => {
      prisma.user.findUnique.mockResolvedValue({
        ...mockUser,
        lockedUntil: new Date(Date.now() + 60000),
      });

      await expect(
        authService.login({
          email: mockUser.email,
          password: 'correct-password',
        }),
      ).rejects.toThrow(AccountLockedException);

      // Password verification must not run while the account is locked.
      expect(argon2.verify).not.toHaveBeenCalled();
    });

    it('should lock the account immediately when the fifth failed attempt is recorded', async () => {
      const lockedUntil = new Date(Date.now() + 15 * 60 * 1000);

      // First lookup returns the user; second lookup returns the updated lock status.
      prisma.user.findUnique
        .mockResolvedValueOnce(mockUser)
        .mockResolvedValueOnce({ lockedUntil });

      jest.mocked(argon2.verify).mockResolvedValue(false);

      await expect(
        authService.login({
          email: mockUser.email,
          password: 'wrong-password',
        }),
      ).rejects.toThrow(AccountLockedException);

      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(prisma.user.findUnique).toHaveBeenCalledTimes(2);
    });

    it('should record a failed login when the password is incorrect', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      jest.mocked(argon2.verify).mockResolvedValue(false);

      await expect(
        authService.login({
          email: mockUser.email,
          password: 'wrong-password',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.$executeRaw).toHaveBeenCalled();
    });

    it('should record a failed login if password verification throws', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser);
      jest.mocked(argon2.verify).mockRejectedValue(
        new Error('Verification failed'),
      );

      await expect(
        authService.login({
          email: mockUser.email,
          password: 'wrong-password',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.$executeRaw).toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('should reject when no refresh token is provided', async () => {
      await expect(authService.refresh()).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject an unknown refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(authService.refresh('invalid-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject a revoked refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: BigInt(1),
        userId: BigInt(1),
        revokedAt: new Date(),
        expiresAt: new Date(Date.now() + 60000),
        user: mockUser,
      });

      await expect(authService.refresh('revoked-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject an expired refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: BigInt(1),
        userId: BigInt(1),
        revokedAt: null,
        expiresAt: new Date(Date.now() - 60000),
        user: mockUser,
      });

      await expect(authService.refresh('expired-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject a token belonging to an inactive user', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: BigInt(1),
        userId: BigInt(1),
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: { ...mockUser, isActive: false },
      });

      await expect(authService.refresh('inactive-user-token')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should rotate a valid refresh token', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: BigInt(1),
        userId: BigInt(1),
        sessionId: 'session-1',
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: mockUser,
      });

      const tx = {
        refreshToken: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          create: jest.fn().mockResolvedValue({}),
        },
      };

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback(tx),
      );

      const result = await authService.refresh('valid-refresh-token');

      expect(result.accessToken).toBe('mock-access-token');
      expect(result.refreshToken).toBeDefined();
      expect(result.refreshToken).not.toBe('valid-refresh-token');

      expect(tx.refreshToken.updateMany).toHaveBeenCalled();
      expect(tx.refreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: BigInt(1),
          sessionId: 'session-1',
        }),
      });
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({ sid: 'session-1' }),
      );
    });

    it('should reject refresh token reuse during rotation', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        id: BigInt(1),
        userId: BigInt(1),
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60000),
        user: mockUser,
      });

      const tx = {
        refreshToken: {
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          create: jest.fn(),
        },
      };

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback(tx),
      );

      await expect(authService.refresh('already-used-token')).rejects.toThrow(
        UnauthorizedException,
      );

      expect(tx.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('should do nothing when no refresh token is provided', async () => {
      await expect(authService.logout()).resolves.toBeUndefined();

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });

    it('should revoke every token in the logged-out session', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue({
        userId: BigInt(1),
        sessionId: 'session-1',
      });
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      await authService.logout('valid-refresh-token');

      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          userId: BigInt(1),
          sessionId: 'session-1',
          revokedAt: null,
        },
        data: {
          revokedAt: expect.any(Date),
        },
      });
    });

    it('should do nothing when the refresh token is unknown', async () => {
      prisma.refreshToken.findUnique.mockResolvedValue(null);

      await expect(
        authService.logout('missing-token'),
      ).resolves.toBeUndefined();

      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});

