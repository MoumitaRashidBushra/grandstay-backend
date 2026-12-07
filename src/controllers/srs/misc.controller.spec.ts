import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';

jest.unstable_mockModule('@prisma/client', () => ({
  PrismaClient: class PrismaClient {},
  UserRole: {
    ADMIN: 'ADMIN',
    RECEPTIONIST: 'RECEPTIONIST',
    CUSTOMER: 'CUSTOMER',
  },
}));

const { HealthController } = await import('./misc.controller.js');

describe('misc controllers', () => {
  const prismaMock = { $queryRaw: jest.fn() };
  let controller: HealthController;

  beforeEach(() => {
    jest.clearAllMocks();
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

    expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('returns service unavailable when the database cannot be reached', async () => {
    prismaMock.$queryRaw.mockRejectedValue(new Error('database unavailable'));

    await expect(controller.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
