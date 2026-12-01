import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { UpdateSettingsDto } from '../../dto/hotel-settings.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';

// Converts an HH:mm time string into a UTC Date representation
// for Prisma's PostgreSQL TIME column.
function toTimeDate(time: string): Date {
  return new Date(`1970-01-01T${time}:00.000Z`);
}

// Formats the database time value as an HH:mm string for API responses.
function formatTime(value: Date): string {
  return value.toISOString().slice(11, 16);
}

// Maps the Prisma model into a clean API response.
function toHotelSettings(settings: {
  id: number;
  name: string;
  address: string;
  phone: string;
  email: string;
  checkinTime: Date;
  checkoutTime: Date;
  timezone: string;
}) {
  return {
    id: settings.id,
    name: settings.name,
    address: settings.address,
    phone: settings.phone,
    email: settings.email,
    checkinTime: formatTime(settings.checkinTime),
    checkoutTime: formatTime(settings.checkoutTime),
    timezone: settings.timezone,
  };
}

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  // Retrieves the single hotel settings record (id = 1).
  async getSettings() {
    const settings = await this.prisma.hotelSettings.findUnique({
      where: { id: 1 },
    });

    // Return 404 when hotel settings have not been configured.
    if (!settings) {
      throw new NotFoundException('Hotel settings have not been configured');
    }

    return toHotelSettings(settings);
  }

  // Updates existing hotel settings or creates the initial record.
  async updateSettings(dto: UpdateSettingsDto) {
    // Validate the supplied IANA timezone before saving it.
    try {
      new Intl.DateTimeFormat('en-US', {
        timeZone: dto.timezone,
      });
    } catch {
      throw new BadRequestException('Invalid timezone');
    }

    // The hotel settings table contains only one record (id = 1).
    // Upsert handles both first-time creation and subsequent updates.
    const settings = await this.prisma.hotelSettings.upsert({
      where: { id: 1 },
      update: {
        name: dto.name,
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        checkinTime: toTimeDate(dto.checkinTime),
        checkoutTime: toTimeDate(dto.checkoutTime),
        timezone: dto.timezone,
      },
      create: {
        id: 1,
        name: dto.name,
        address: dto.address,
        phone: dto.phone,
        email: dto.email,
        checkinTime: toTimeDate(dto.checkinTime),
        checkoutTime: toTimeDate(dto.checkoutTime),
        timezone: dto.timezone,
      },
    });

    return toHotelSettings(settings);
  }
}
