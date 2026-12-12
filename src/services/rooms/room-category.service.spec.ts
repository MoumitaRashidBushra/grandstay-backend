import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';

import { RoomCategoryService } from './room-category.service.js';

describe('RoomCategoryService', () => {
  const category = {
    id: 1,
    name: 'Standard',
    nightlyPrice: { toString: () => '2500' },
    capacity: 2,
    description: 'Standard room',
    facilities: ['Wi-Fi'],
    updatedAt: new Date('2026-12-10T10:00:00.000Z'),
  };

  let prisma: {
    roomCategory: {
      findMany: ReturnType<typeof jest.fn>;
      findUnique: ReturnType<typeof jest.fn>;
      update: ReturnType<typeof jest.fn>;
    };
    auditLog: {
      create: ReturnType<typeof jest.fn>;
    };
    $transaction: ReturnType<typeof jest.fn>;
  };

  let service: RoomCategoryService;

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      roomCategory: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      auditLog: {
        create: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    prisma.$transaction.mockImplementation(async (callback: unknown) => {
      return (callback as (tx: typeof prisma) => Promise<unknown>)(prisma);
    });

    service = new RoomCategoryService(prisma as never);
  });

  it('lists room categories ordered by ID', async () => {
    prisma.roomCategory.findMany.mockResolvedValue([category]);

    const result = await service.list();

    expect(prisma.roomCategory.findMany).toHaveBeenCalledWith({
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        nightlyPrice: true,
        capacity: true,
        description: true,
        facilities: true,
        updatedAt: true,
      },
    });

    expect(result).toEqual([category]);
  });

  it('returns a category by ID', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);

    const result = await service.getById('1');

    expect(prisma.roomCategory.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
      }),
    );

    expect(result).toEqual(category);
  });

  it('throws NotFoundException when category does not exist', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(null);

    await expect(service.getById('99')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects an invalid category ID', async () => {
    await expect(service.getById('invalid')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(prisma.roomCategory.findUnique).not.toHaveBeenCalled();
  });

  it('updates category details and writes an audit log', async () => {
    const updatedCategory = {
      ...category,
      nightlyPrice: { toString: () => '3000' },
      capacity: 3,
      description: 'Updated description',
      facilities: ['Wi-Fi', 'TV'],
    };

    prisma.roomCategory.findUnique.mockResolvedValue(category);
    prisma.roomCategory.update.mockResolvedValue(updatedCategory);
    prisma.auditLog.create.mockResolvedValue({});

    const dto = {
      categoryId: 1,
      nightlyPrice: 3000,
      capacity: 3,
      description: 'Updated description',
      facilities: ['Wi-Fi', 'TV'],
    };

    const result = await service.update(dto, '10');

    expect(prisma.roomCategory.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        nightlyPrice: 3000,
        capacity: 3,
        description: 'Updated description',
        facilities: ['Wi-Fi', 'TV'],
      },
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: BigInt(10),
          action: 'CATEGORY_UPDATED',
          entityType: 'ROOM_CATEGORY',
          entityId: BigInt(1),
          beforeData: {
            nightlyPrice: '2500',
            capacity: 2,
            description: 'Standard room',
            facilities: ['Wi-Fi'],
          },
          afterData: {
            nightlyPrice: '3000',
            capacity: 3,
            description: 'Updated description',
            facilities: ['Wi-Fi', 'TV'],
          },
        }),
      }),
    );

    expect(result).toMatchObject({
      id: 1,
      name: 'Standard',
      capacity: 3,
      description: 'Updated description',
      facilities: ['Wi-Fi', 'TV'],
    });
  });

  it('throws NotFoundException when updating an unknown category', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(null);

    await expect(
      service.update({ categoryId: 99, nightlyPrice: 3000 }, '10'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.roomCategory.update).not.toHaveBeenCalled();
  });

  it('rejects an update without category changes', async () => {
    await expect(
      service.update({ categoryId: 1 }, '10'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.roomCategory.findUnique).not.toHaveBeenCalled();
    expect(prisma.roomCategory.update).not.toHaveBeenCalled();
  });

  it('rejects an update when all category changes are undefined', async () => {
    await expect(
      service.update(
        { categoryId: 1, description: undefined, capacity: undefined },
        '10',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.roomCategory.findUnique).not.toHaveBeenCalled();
    expect(prisma.roomCategory.update).not.toHaveBeenCalled();
  });
});
