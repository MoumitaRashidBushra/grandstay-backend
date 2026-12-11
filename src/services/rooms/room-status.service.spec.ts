import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BookingStatus, RoomStatus } from '@prisma/client';

import { RoomStatusService } from './room-status.service.js';

describe('RoomStatusService', () => {
  let prisma: {
    room: {
      findUnique: ReturnType<typeof jest.fn>;
      update: ReturnType<typeof jest.fn>;
    };
    hotelSettings: {
      findUnique: ReturnType<typeof jest.fn>;
    };
    booking: {
      findMany: ReturnType<typeof jest.fn>;
    };
    auditLog: {
      create: ReturnType<typeof jest.fn>;
    };
    $transaction: ReturnType<typeof jest.fn>;
  };

  let service: RoomStatusService;

  const room = {
    id: 1,
    number: '101',
    categoryId: 1,
    status: RoomStatus.AVAILABLE,
    statusNote: null,
    category: { id: 1, name: 'Standard' },
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma = {
      room: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      hotelSettings: {
        findUnique: jest.fn(),
      },
      booking: {
        findMany: jest.fn(),
      },
      auditLog: {
        create: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    prisma.$transaction.mockImplementation(async (callback: unknown) => {
      return (callback as (tx: typeof prisma) => Promise<unknown>)(prisma);
    });

    prisma.hotelSettings.findUnique.mockResolvedValue({
      timezone: 'Asia/Dhaka',
    });

    service = new RoomStatusService(prisma as never);
  });

  it('throws NotFoundException when room does not exist', async () => {
    prisma.room.findUnique.mockResolvedValue(null);

    await expect(
      service.transition(1, RoomStatus.MAINTENANCE, undefined, '10'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('does not allow a retired room to be reactivated', async () => {
    prisma.room.findUnique.mockResolvedValue({
      ...room,
      status: RoomStatus.RETIRED,
    });

    await expect(
      service.transition(1, RoomStatus.AVAILABLE, undefined, '10'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('rejects a transition to the current status', async () => {
    prisma.room.findUnique.mockResolvedValue(room);

    await expect(
      service.transition(1, RoomStatus.AVAILABLE, undefined, '10'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('rejects an invalid status transition', async () => {
    prisma.room.findUnique.mockResolvedValue({
      ...room,
      status: RoomStatus.MAINTENANCE,
    });

    await expect(
      service.transition(1, RoomStatus.MAINTENANCE, undefined, '10'),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.room.update).not.toHaveBeenCalled();
  });

  it('moves an available room to maintenance and returns booking warnings', async () => {
    const updatedRoom = {
      ...room,
      status: RoomStatus.MAINTENANCE,
      statusNote: 'Repair work',
    };

    const futureBooking = {
      reference: 'GS-261210-00001',
      leadGuestName: 'Test Guest',
      checkIn: new Date('2027-01-10T00:00:00.000Z'),
      checkOut: new Date('2027-01-12T00:00:00.000Z'),
    };

    prisma.room.findUnique.mockResolvedValue(room);
    prisma.room.update.mockResolvedValue(updatedRoom);
    prisma.booking.findMany.mockResolvedValue([futureBooking]);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.transition(
      1,
      RoomStatus.MAINTENANCE,
      'Repair work',
      '10',
    );

    expect(prisma.hotelSettings.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      select: { timezone: true },
    });

    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          roomId: 1,
          status: BookingStatus.CONFIRMED,
          checkIn: { gte: expect.any(Date) },
        },
      }),
    );

    expect(result.warnings).toEqual({
      futureConfirmedBookings: [futureBooking],
    });

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          actorId: BigInt(10),
          action: 'ROOM_STATUS_CHANGED',
          entityType: 'ROOM',
          entityId: BigInt(1),
        }),
      }),
    );
  });

  it('moves a maintenance room back to available and clears its status note', async () => {
    const maintenanceRoom = {
      ...room,
      status: RoomStatus.MAINTENANCE,
      statusNote: 'Repair work',
    };

    const updatedRoom = {
      ...room,
      status: RoomStatus.AVAILABLE,
      statusNote: null,
    };

    prisma.room.findUnique.mockResolvedValue(maintenanceRoom);
    prisma.room.update.mockResolvedValue(updatedRoom);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.transition(
      1,
      RoomStatus.AVAILABLE,
      undefined,
      '10',
    );

    expect(prisma.room.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        status: RoomStatus.AVAILABLE,
        statusNote: null,
      },
      include: { category: true },
    });

    expect(prisma.hotelSettings.findUnique).not.toHaveBeenCalled();
    expect(prisma.booking.findMany).not.toHaveBeenCalled();
    expect(result.status).toBe(RoomStatus.AVAILABLE);
    expect(result.statusNote).toBeNull();
  });

  it('moves an available room to retired', async () => {
    const updatedRoom = {
      ...room,
      status: RoomStatus.RETIRED,
    };

    prisma.room.findUnique.mockResolvedValue(room);
    prisma.room.update.mockResolvedValue(updatedRoom);
    prisma.auditLog.create.mockResolvedValue({});

    const result = await service.transition(
      1,
      RoomStatus.RETIRED,
      'Permanently closed',
      '10',
    );

    expect(result.status).toBe(RoomStatus.RETIRED);
    expect(prisma.booking.findMany).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('propagates database errors', async () => {
    prisma.room.findUnique.mockRejectedValue(new Error('db down'));

    await expect(
      service.transition(1, RoomStatus.MAINTENANCE, undefined, '10'),
    ).rejects.toThrow('db down');
  });
});
