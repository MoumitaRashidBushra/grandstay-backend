import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { ROLES_KEY } from '../../auth/decorators/roles.decorator.js';
import { MeController } from './me.controller.js';

describe('MeController', () => {
  const prismaMock = {
    user: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  };
  let controller: MeController;

  const request = { user: { sub: '42' } } as never;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new MeController(prismaMock as never, {} as never);
  });

  it('returns the profile with the id converted to a string', async () => {
    prismaMock.user.findUnique.mockResolvedValue({
      id: 42n,
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      mobile: '0123456789',
      role: 'CUSTOMER',
      mustResetPw: false,
    });

    const result = await controller.getProfile(request);

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: 42n },
      select: {
        id: true,
        fullName: true,
        email: true,
        mobile: true,
        role: true,
        mustResetPw: true,
      },
    });
    expect(result).toEqual({
      id: '42',
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      mobile: '0123456789',
      role: 'CUSTOMER',
      mustResetPw: false,
    });
  });

  it('allows every signed-in role to read their own profile', () => {
    const handler = Object.getOwnPropertyDescriptor(
      MeController.prototype,
      'getProfile',
    )?.value;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
      UserRole.ADMIN,
      UserRole.RECEPTIONIST,
      UserRole.CUSTOMER,
    ]);
  });

  it('throws NotFoundException when the user does not exist', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);

    await expect(controller.getProfile(request)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('updates only the signed-in user name and mobile', async () => {
    prismaMock.user.update.mockResolvedValue({
      id: 42n,
      fullName: 'Jane Smith',
      email: 'jane@example.com',
      mobile: '01712345678',
      role: 'CUSTOMER',
      mustResetPw: false,
    });

    const result = await controller.updateProfile(request, {
      fullName: 'Jane Smith',
      mobile: '01712345678',
    });

    expect(prismaMock.user.update).toHaveBeenCalledWith({
      where: { id: 42n },
      data: { fullName: 'Jane Smith', mobile: '01712345678' },
      select: {
        id: true,
        fullName: true,
        email: true,
        mobile: true,
        role: true,
        mustResetPw: true,
      },
    });
    expect(result).toMatchObject({
      id: '42',
      email: 'jane@example.com',
      role: 'CUSTOMER',
    });
  });

  it('rejects profile updates without any supported fields', async () => {
    await expect(controller.updateProfile(request, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('returns a conflict when the mobile belongs to another account', async () => {
    prismaMock.user.update.mockRejectedValue({
      code: 'P2002',
      meta: { target: ['mobile'] },
    });

    await expect(
      controller.updateProfile(request, { mobile: '01712345678' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects an already-used mobile before updating the profile', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: 17n });

    await expect(
      controller.updateProfile(request, { mobile: '01712345678' }),
    ).rejects.toMatchObject({
      response: {
        code: 'MOBILE_TAKEN',
        message: 'Mobile number is already registered',
      },
    });

    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('allows every signed-in role to update only their own profile', () => {
    const handler = Object.getOwnPropertyDescriptor(
      MeController.prototype,
      'updateProfile',
    )?.value;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([
      UserRole.ADMIN,
      UserRole.RECEPTIONIST,
      UserRole.CUSTOMER,
    ]);
  });
});
