import { jest } from '@jest/globals';

// Replace PrismaClient so no generated client or database is needed.
jest.unstable_mockModule('@prisma/client', () => ({
  PrismaClient: class {
    $connect = jest.fn().mockResolvedValue(undefined);
    $disconnect = jest.fn().mockResolvedValue(undefined);
  },
}));

const { PrismaService } = await import('./prisma.service.js');

describe('PrismaService', () => {
  it('connects on module init', async () => {
    const service = new PrismaService();
    await service.onModuleInit();
    expect(Reflect.get(service, '$connect')).toHaveBeenCalledTimes(1);
  });

  it('disconnects on module destroy', async () => {
    const service = new PrismaService();
    await service.onModuleDestroy();
    expect(Reflect.get(service, '$disconnect')).toHaveBeenCalledTimes(1);
  });
});
