import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { RoomsService } from './rooms.service.js';

describe('RoomsService', () => {
  let prisma: {
    room: {
      findMany: ReturnType<typeof jest.fn>;
      findUnique: ReturnType<typeof jest.fn>;
      create: ReturnType<typeof jest.fn>;
      update: ReturnType<typeof jest.fn>;
      delete: ReturnType<typeof jest.fn>;
    };
    roomCategory: {
      findUnique: ReturnType<typeof jest.fn>;
    };
    booking: {
      count: ReturnType<typeof jest.fn>;
      findMany: ReturnType<typeof jest.fn>;
      deleteMany: ReturnType<typeof jest.fn>;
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

  let roomStatusService: {
    transition: ReturnType<typeof jest.fn>;
  };

  let service: RoomsService;

  const category = {
    id: 1,
    name: 'Standard',
    nightlyPrice: 2500,
    capacity: 2,
  };

  const room = {
    id: 1,
    number: '101',
    categoryId: 1,
    floor: 1,
    status: 'AVAILABLE',
    category,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      room: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      roomCategory: {
        findUnique: jest.fn(),
      },
      booking: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn(),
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

    roomStatusService = {
      transition: jest.fn(),
    };

    service = new RoomsService(prisma as never, roomStatusService as never);
  });

  it('lists rooms with the supplied filters and sorting', async () => {
    prisma.room.findMany.mockResolvedValue([
      {
        ...room,
        bookings: [{ id: 5 }],
        _count: { bookings: 2 },
      },
    ]);

    const query = {
      number: '10',
      categoryId: 1,
      floor: 1,
      status: 'AVAILABLE',
    };

    const result = await service.list(query as never);

    expect(prisma.room.findMany).toHaveBeenCalledWith({
      where: {
        number: { contains: '10', mode: 'insensitive' },
        categoryId: 1,
        floor: 1,
        status: 'AVAILABLE',
      },
      include: {
        category: {
          select: {
            id: true,
            name: true,
            nightlyPrice: true,
            capacity: true,
          },
        },
        bookings: {
          where: { status: 'CHECKED_IN' },
          select: { id: true },
          take: 1,
        },
        _count: {
          select: { bookings: true },
        },
      },
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
    });

    expect(result).toEqual([
      {
        ...room,
        bookingCount: 2,
        occupied: true,
      },
    ]);
  });

  it('returns room details with booking history', async () => {
    prisma.room.findUnique.mockResolvedValue(room);

    const result = await service.getById('1');

    expect(prisma.room.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        include: expect.objectContaining({
          category: true,
          bookings: expect.any(Object),
        }),
      }),
    );

    expect(result).toEqual(room);
  });

  it('throws NotFoundException when room does not exist', async () => {
    prisma.room.findUnique.mockResolvedValue(null);

    await expect(service.getById('1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects an invalid room ID', async () => {
    await expect(service.getById('invalid')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(prisma.room.findUnique).not.toHaveBeenCalled();
  });

  it('creates a room and writes an audit log', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);
    prisma.room.create.mockResolvedValue(room);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.create(
      { number: '101', categoryId: 1, floor: 1 },
      '10',
    );

    expect(prisma.room.create).toHaveBeenCalledWith({
      data: {
        number: '101',
        categoryId: 1,
        floor: 1,
      },
      include: { category: true },
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: BigInt(10),
          action: 'ROOM_CREATED',
          entityType: 'ROOM',
          entityId: BigInt(1),
        }),
      }),
    );

    expect(result).toEqual(room);
  });

  it('throws NotFoundException when creating a room with an unknown category', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(null);

    await expect(
      service.create({ number: '101', categoryId: 99, floor: 1 }, '10'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.room.create).not.toHaveBeenCalled();
  });

  it('maps duplicate room numbers to ROOM_NUMBER_TAKEN', async () => {
    prisma.roomCategory.findUnique.mockResolvedValue(category);

    prisma.room.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.22.0',
      }),
    );

    await expect(
      service.create({ number: '101', categoryId: 1, floor: 1 }, '10'),
    ).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'ROOM_NUMBER_TAKEN',
      }),
    });
  });

  it('rejects an empty room update', async () => {
    prisma.room.findUnique.mockResolvedValue(room);

    await expect(service.update('1', {}, '10')).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('rejects a room update when all supplied fields are undefined', async () => {
    prisma.room.findUnique.mockResolvedValue(room);

    await expect(
      service.update('1', { floor: undefined }, '10'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.room.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 1 } }),
    );
    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('blocks category changes when booking history exists', async () => {
    prisma.room.findUnique.mockResolvedValue(room);
    prisma.booking.count.mockResolvedValue(1);

    await expect(
      service.update('1', { categoryId: 2 }, '10'),
    ).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'ROOM_HAS_BOOKINGS',
      }),
    });

    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('updates room details and writes an audit log', async () => {
    const updatedRoom = {
      ...room,
      number: '102',
      floor: 2,
    };

    prisma.room.findUnique.mockResolvedValue(room);
    prisma.room.update.mockResolvedValue(updatedRoom);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.update('1', { number: '102', floor: 2 }, '10');

    expect(prisma.room.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        number: '102',
        floor: 2,
      },
      include: { category: true },
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: BigInt(10),
          action: 'ROOM_UPDATED',
          entityType: 'ROOM',
          entityId: BigInt(1),
        }),
      }),
    );

    expect(result).toEqual(updatedRoom);
  });

  it('deletes a room without booking history and writes an audit log', async () => {
    prisma.room.findUnique.mockResolvedValue(room);
    prisma.room.delete.mockResolvedValue(room);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.delete('1', '10');

    expect(prisma.room.delete).toHaveBeenCalledWith({
      where: { id: 1 },
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: BigInt(10),
          action: 'ROOM_DELETED',
          entityType: 'ROOM',
          entityId: BigInt(1),
          afterData: Prisma.JsonNull,
        }),
      }),
    );

    expect(result).toEqual({
      message: 'Room deleted successfully',
      id: 1,
    });
  });

  it('blocks room deletion when booking history exists', async () => {
    prisma.room.findUnique.mockResolvedValue(room);
    prisma.booking.count.mockResolvedValue(2);

    await expect(service.delete('1', '10')).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'ROOM_HAS_HISTORY',
      }),
    });

    expect(prisma.room.delete).not.toHaveBeenCalled();
    expect(prisma.booking.deleteMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('throws NotFoundException when deleting a nonexistent room', async () => {
    prisma.room.findUnique.mockResolvedValue(null);

    await expect(service.delete('1', '10')).rejects.toBeInstanceOf(
      NotFoundException,
    );

    expect(prisma.room.delete).not.toHaveBeenCalled();
  });
  it('delegates status changes to the room state machine', async () => {
    roomStatusService.transition.mockResolvedValue({
      ...room,
      status: 'MAINTENANCE',
    });

    const result = await service.updateStatus(
      '1',
      'MAINTENANCE' as never,
      'Repair work',
      '10',
    );

    expect(roomStatusService.transition).toHaveBeenCalledWith(
      1,
      'MAINTENANCE',
      'Repair work',
      '10',
    );

    expect(result.status).toBe('MAINTENANCE');
  });
});
