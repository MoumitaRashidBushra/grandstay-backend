import { jest } from '@jest/globals';
import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AvailabilityService } from './availability.service.js';

describe('AvailabilityService', () => {
  const now = new Date('2026-11-05T06:00:00.000Z');

  const deluxe = {
    id: 2,
    name: 'Deluxe',
    nightlyPrice: new Prisma.Decimal('4000.00'),
    capacity: 3,
    description: 'An enhanced room',
    facilities: ['Wi-Fi', 'Coffee'],
    rooms: [{ id: 201 }, { id: 202 }],
  };

  const suite = {
    id: 3,
    name: 'Suite',
    nightlyPrice: new Prisma.Decimal('7000.00'),
    capacity: 4,
    description: 'A spacious room',
    facilities: ['Wi-Fi'],
    rooms: [{ id: 301 }],
  };

  let prisma: {
    hotelSettings: { findUnique: ReturnType<typeof jest.fn> };
    roomCategory: { findMany: ReturnType<typeof jest.fn> };
    $queryRaw: ReturnType<typeof jest.fn>;
  };

  let service: AvailabilityService;

  beforeEach(() => {
    prisma = {
      hotelSettings: {
        findUnique: jest.fn().mockResolvedValue({ timezone: 'Asia/Dhaka' }),
      },
      roomCategory: {
        findMany: jest.fn().mockResolvedValue([deluxe, suite]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    service = new AvailabilityService(prisma as never);
  });

  function overlapQuery(): string {
    const strings = prisma.$queryRaw.mock.calls[0][0] as string[];
    return strings.join('');
  }

  function overlapValues(): unknown[] {
    return prisma.$queryRaw.mock.calls[0].slice(1);
  }

  it('hides a category when every available room is booked for part of the stay', async () => {
    prisma.$queryRaw.mockResolvedValue([{ roomId: 201 }, { roomId: 202 }]);

    const result = await service.search(
      { checkIn: '2026-11-10', checkOut: '2026-11-13', guests: '2' },
      now,
    );

    expect(overlapQuery()).toContain(
      "status::text IN ('CONFIRMED', 'CHECKED_IN')",
    );
    expect(overlapQuery()).toContain('b.stay && daterange(');
    expect(overlapValues()).toEqual(
      expect.arrayContaining(['2026-11-10', '2026-11-13']),
    );
    expect(result.categories.map((category) => category.name)).toEqual([
      'Suite',
    ]);
    expect(result.nights).toBe(3);
    expect(result.categories[0]).toMatchObject({
      nightlyPrice: '7000.00',
      total: '21000.00',
      capacity: 4,
      facilities: ['Wi-Fi'],
      freeRooms: 1,
    });
  });

  it('keeps a category when one room is free for every night', async () => {
    prisma.$queryRaw.mockResolvedValue([{ roomId: 201 }]);

    const result = await service.search(
      { checkIn: '2026-11-10', checkOut: '2026-11-13', guests: '2' },
      now,
    );

    const deluxeResult = result.categories.find(
      (category) => category.name === 'Deluxe',
    );
    expect(deluxeResult?.freeRooms).toBe(1);
  });

  it('counts a room as free when the search starts on its check-out day', async () => {
    prisma.roomCategory.findMany.mockResolvedValue([
      { ...deluxe, rooms: [{ id: 201 }] },
    ]);
    prisma.$queryRaw.mockResolvedValue([]);

    const result = await service.search(
      { checkIn: '2026-11-13', checkOut: '2026-11-15', guests: '2' },
      now,
    );

    expect(overlapValues()).toEqual(
      expect.arrayContaining(['2026-11-13', '2026-11-15']),
    );
    expect(result.categories).toHaveLength(1);
    expect(result.categories[0].freeRooms).toBe(1);
  });

  it('offers only categories that can hold the guest count', async () => {
    prisma.roomCategory.findMany.mockResolvedValue([suite]);

    const result = await service.search(
      { checkIn: '2026-11-10', checkOut: '2026-11-13', guests: '4' },
      now,
    );

    expect(prisma.roomCategory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { capacity: { gte: 4 } },
      }),
    );
    expect(result.categories.map((category) => category.name)).toEqual([
      'Suite',
    ]);
    expect(result.categories[0].total).toBe('21000.00');
  });

  it('leaves out maintenance and retired rooms because only available rooms are loaded', async () => {
    prisma.roomCategory.findMany.mockResolvedValue([
      { ...deluxe, rooms: [] },
      suite,
    ]);

    const result = await service.search(
      { checkIn: '2026-11-10', checkOut: '2026-11-13', guests: '2' },
      now,
    );

    expect(prisma.roomCategory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: {
          rooms: {
            where: { status: 'AVAILABLE' },
            select: { id: true },
          },
        },
      }),
    );
    expect(result.categories.map((category) => category.name)).toEqual([
      'Suite',
    ]);
  });

  it.each([
    ['2026-11-13', '2026-11-13', 'CHECKOUT_NOT_AFTER'],
    ['2026-11-13', '2026-11-10', 'CHECKOUT_NOT_AFTER'],
    ['2026-11-04', '2026-11-06', 'CHECKIN_IN_PAST'],
    ['2027-11-10', '2027-11-12', 'BEYOND_WINDOW'],
    ['2026-11-10', '2026-12-11', 'STAY_TOO_LONG'],
  ])('rejects %s to %s with %s', async (checkIn, checkOut, code) => {
    await expect(
      service.search({ checkIn, checkOut, guests: '2' }, now),
    ).rejects.toMatchObject({
      status: 422,
      response: expect.objectContaining({ code }),
    });

    expect(prisma.roomCategory.findMany).not.toHaveBeenCalled();
  });

  it('rejects a search that omits the dates', async () => {
    await expect(service.search({ guests: '2' }, now)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('allows a check-in exactly 365 days ahead', async () => {
    const result = await service.search(
      { checkIn: '2027-11-05', checkOut: '2027-11-06', guests: '2' },
      now,
    );

    expect(result.checkIn).toBe('2027-11-05');
    expect(result.categories.length).toBeGreaterThan(0);
  });

  it('uses UnprocessableEntityException for an impossible stay', async () => {
    await expect(
      service.search(
        { checkIn: '2026-11-10', checkOut: '2026-11-10', guests: '2' },
        now,
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});
