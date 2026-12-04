import { ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, it, expect, vi } from 'vitest';

vi.mock('@prisma/client', () => ({
  PrismaClient: class PrismaClient {},
  UserRole: {
    ADMIN: 'ADMIN',
    RECEPTIONIST: 'RECEPTIONIST',
    CUSTOMER: 'CUSTOMER',
  },
}));

import { HealthController } from './misc.controller.js';

describe('misc controllers', () => {
  const prismaMock = { $queryRaw: vi.fn() };
  let controller: HealthController;

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new HealthController(prismaMock as never);
  });

  it('health returns ok', () => {
    expect(controller.health()).toMatchObject({
      status: 'ok',
      endpoint: 'health',
    });
  });

  it('ready checks database availability', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    await expect(controller.ready()).resolves.toMatchObject({
      status: 'ok',
      endpoint: 'ready',
    });

    expect(prismaMock.$queryRaw).toHaveBeenCalledOnce();
  });

  it('returns service unavailable when the database cannot be reached', async () => {
    prismaMock.$queryRaw.mockRejectedValue(new Error('database unavailable'));

    await expect(controller.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
