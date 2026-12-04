import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SettingsService } from './settings.service.js';

describe('SettingsService', () => {
  const hotelSettings = {
    id: 1,
    name: 'GrandStay Hotel',
    address: 'Dhaka, Bangladesh',
    phone: '+8801700000000',
    email: 'contact@grandstay.example',
    checkinTime: new Date('1970-01-01T14:00:00.000Z'),
    checkoutTime: new Date('1970-01-01T12:00:00.000Z'),
    timezone: 'Asia/Dhaka',
  };

  const validDto = {
    name: 'GrandStay Hotel',
    address: 'Dhaka, Bangladesh',
    phone: '+8801700000000',
    email: 'contact@grandstay.example',
    checkinTime: '14:00',
    checkoutTime: '12:00',
    timezone: 'Asia/Dhaka',
  };

  let prisma: {
    hotelSettings: {
      findUnique: ReturnType<typeof vi.fn>;
      upsert: ReturnType<typeof vi.fn>;
    };
  };

  let service: SettingsService;

  beforeEach(() => {
    vi.clearAllMocks();

    prisma = {
      hotelSettings: {
        findUnique: vi.fn(),
        upsert: vi.fn(),
      },
    };

    service = new SettingsService(prisma as never);
  });

  it('returns the current hotel settings', async () => {
    prisma.hotelSettings.findUnique.mockResolvedValue(hotelSettings);

    const result = await service.getSettings();

    expect(prisma.hotelSettings.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
    });

    expect(result).toEqual({
      ...hotelSettings,
      checkinTime: '14:00',
      checkoutTime: '12:00',
    });
  });

  it('throws NotFoundException when hotel settings do not exist', async () => {
    prisma.hotelSettings.findUnique.mockResolvedValue(null);

    await expect(service.getSettings()).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('updates the existing hotel settings', async () => {
    prisma.hotelSettings.upsert.mockResolvedValue({
      ...hotelSettings,
      name: 'GrandStay Premium Hotel',
    });

    const result = await service.updateSettings({
      ...validDto,
      name: 'GrandStay Premium Hotel',
    });

    expect(prisma.hotelSettings.upsert).toHaveBeenCalledWith({
      where: { id: 1 },
      update: {
        name: 'GrandStay Premium Hotel',
        address: validDto.address,
        phone: validDto.phone,
        email: validDto.email,
        checkinTime: new Date('1970-01-01T14:00:00.000Z'),
        checkoutTime: new Date('1970-01-01T12:00:00.000Z'),
        timezone: validDto.timezone,
      },
      create: {
        id: 1,
        name: 'GrandStay Premium Hotel',
        address: validDto.address,
        phone: validDto.phone,
        email: validDto.email,
        checkinTime: new Date('1970-01-01T14:00:00.000Z'),
        checkoutTime: new Date('1970-01-01T12:00:00.000Z'),
        timezone: validDto.timezone,
      },
    });

    expect(result.name).toBe('GrandStay Premium Hotel');
  });

  it('creates the initial hotel settings record when none exists', async () => {
    prisma.hotelSettings.upsert.mockResolvedValue(hotelSettings);

    const result = await service.updateSettings(validDto);

    expect(prisma.hotelSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        create: expect.objectContaining({
          id: 1,
          name: validDto.name,
        }),
      }),
    );

    expect(result.checkinTime).toBe('14:00');
    expect(result.checkoutTime).toBe('12:00');
  });

  it('rejects an invalid timezone', async () => {
    await expect(
      service.updateSettings({
        ...validDto,
        timezone: 'Invalid/Timezone',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.hotelSettings.upsert).not.toHaveBeenCalled();
  });

  it('propagates unexpected database errors', async () => {
    prisma.hotelSettings.upsert.mockRejectedValue(new Error('db down'));

    await expect(service.updateSettings(validDto)).rejects.toThrow('db down');
  });
});
