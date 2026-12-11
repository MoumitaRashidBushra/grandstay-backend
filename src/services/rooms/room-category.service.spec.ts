import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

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
      findFirst: ReturnType<typeof jest.fn>;
      create: ReturnType<typeof jest.fn>;
      update: ReturnType<typeof jest.fn>;
      delete: ReturnType<typeof jest.fn>;
    };
    room: {
      findMany: ReturnType<typeof jest.fn>;
      deleteMany: ReturnType<typeof jest.fn>;
    };
    booking: {
      count: ReturnType<typeof jest.fn>;
      findMany: ReturnType<typeof jest.fn>;
      deleteMany: ReturnType<typeof jest.fn>;
      update: ReturnType<typeof jest.fn>;
      updateMany: ReturnType<typeof jest.fn>;
    };
    invoice: {
      deleteMany: ReturnType<typeof jest.fn>;
    };
    payment: {
      deleteMany: ReturnType<typeof jest.fn>;
    };
    refund: {
      deleteMany: ReturnType<typeof jest.fn>;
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
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      room: {
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
      },
      booking: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      invoice: {
        deleteMany: jest.fn(),
      },
      payment: {
        deleteMany: jest.fn(),
      },
      refund: {
        deleteMany: jest.fn(),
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

  it('keeps existing booking prices when the nightly price changes', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);
    prisma.roomCategory.update.mockResolvedValue({
      ...category,
      nightlyPrice: { toString: () => '3200' },
    });
    prisma.auditLog.create.mockResolvedValue({});

    await service.update({ categoryId: 1, nightlyPrice: 3200 }, '10');

    expect(prisma.roomCategory.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { nightlyPrice: 3200 },
    });
    expect(prisma.booking.update).not.toHaveBeenCalled();
    expect(prisma.booking.updateMany).not.toHaveBeenCalled();
  });

  it('creates a category and writes an audit log', async () => {
    const created = {
      id: 4,
      name: 'Family',
      nightlyPrice: { toString: () => '5500' },
      capacity: 4,
      description: 'A family room',
      facilities: ['Wi-Fi'],
      updatedAt: new Date('2026-12-11T00:00:00.000Z'),
    };

    prisma.roomCategory.findFirst.mockResolvedValue(null);
    prisma.roomCategory.create.mockResolvedValue(created);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.create(
      {
        name: 'Family',
        nightlyPrice: 5500,
        capacity: 4,
        description: 'A family room',
        facilities: [' Wi-Fi ', ''],
      },
      '10',
    );

    expect(prisma.roomCategory.create).toHaveBeenCalledWith({
      data: {
        name: 'Family',
        nightlyPrice: 5500,
        capacity: 4,
        description: 'A family room',
        facilities: ['Wi-Fi'],
      },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'CATEGORY_CREATED',
          entityType: 'ROOM_CATEGORY',
          entityId: BigInt(4),
        }),
      }),
    );
    expect(result).toMatchObject({
      id: 4,
      name: 'Family',
      capacity: 4,
      facilities: ['Wi-Fi'],
    });
  });

  it('rejects a duplicate category name', async () => {
    prisma.roomCategory.findFirst.mockResolvedValue({ id: 1 });

    await expect(
      service.create(
        { name: 'standard', nightlyPrice: 2500, capacity: 2 },
        '10',
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.roomCategory.create).not.toHaveBeenCalled();
  });

  it('maps a unique-name race to a conflict', async () => {
    prisma.roomCategory.findFirst.mockResolvedValue(null);
    prisma.roomCategory.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.22.0',
      }),
    );

    await expect(
      service.create({ name: 'Family', nightlyPrice: 5500, capacity: 4 }, '10'),
    ).rejects.toBeInstanceOf(ConflictException);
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

  it('deletes a category that has no rooms', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);
    prisma.room.findMany.mockResolvedValue([]);
    prisma.roomCategory.delete.mockResolvedValue(category);
    prisma.auditLog.create.mockResolvedValue({});

    await expect(service.delete('1', '10')).resolves.toEqual({
      message: 'Room category deleted successfully',
      id: 1,
    });

    expect(prisma.roomCategory.delete).toHaveBeenCalledWith({
      where: { id: 1 },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'CATEGORY_DELETED',
          entityType: 'ROOM_CATEGORY',
        }),
      }),
    );
  });

  it('deletes a category and its rooms when none are booked', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);
    prisma.room.findMany.mockResolvedValue([{ id: 8 }]);
    prisma.booking.count.mockResolvedValue(0);
    prisma.roomCategory.delete.mockResolvedValue(category);
    prisma.auditLog.create.mockResolvedValue({});

    await expect(service.delete('1', '10')).resolves.toEqual({
      message: 'Room category deleted successfully',
      id: 1,
    });

    expect(prisma.booking.deleteMany).not.toHaveBeenCalled();
    expect(prisma.room.deleteMany).toHaveBeenCalledWith({
      where: { categoryId: 1 },
    });
    expect(prisma.roomCategory.delete).toHaveBeenCalledWith({
      where: { id: 1 },
    });
  });

  it('refuses to delete a category that has a booked room', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);
    prisma.room.findMany.mockResolvedValue([{ id: 8 }]);
    prisma.booking.count.mockResolvedValue(1);

    await expect(service.delete('1', '10')).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(prisma.room.deleteMany).not.toHaveBeenCalled();
    expect(prisma.roomCategory.delete).not.toHaveBeenCalled();
    expect(prisma.booking.deleteMany).not.toHaveBeenCalled();
  });
});
