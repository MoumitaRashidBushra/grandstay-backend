import {
  BadRequestException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, RoomStatus } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service.js';

const MAX_NIGHTS = 30;
const MAX_DAYS_AHEAD = 365;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface AvailabilityQuery {
  checkIn?: string;
  checkOut?: string;
  guests?: string;
}

export interface AvailableCategory {
  id: number;
  name: string;
  nightlyPrice: string;
  capacity: number;
  description: string;
  facilities: string[];
  nights: number;
  total: string;
  freeRooms: number;
}

export interface ValidatedStay {
  checkIn: Date;
  checkOut: Date;
  guests: number;
  nights: number;
}

@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async search(query: AvailabilityQuery, now = new Date()) {
    const { checkIn, checkOut, guests, nights } = await this.validateStay(
      query,
      now,
    );

    const categories = await this.prisma.roomCategory.findMany({
      where: { capacity: { gte: guests } },
      orderBy: { id: 'asc' },
      include: {
        rooms: {
          where: { status: RoomStatus.AVAILABLE },
          select: { id: true },
        },
      },
    });

    const roomIds = categories.flatMap((category) =>
      category.rooms.map((room) => room.id),
    );
    const busyRoomIds = await this.busyRoomIds(roomIds, checkIn, checkOut);

    const available: AvailableCategory[] = [];

    for (const category of categories) {
      const freeRooms = category.rooms.filter(
        (room) => !busyRoomIds.has(room.id),
      ).length;

      if (freeRooms === 0) {
        continue;
      }

      available.push({
        id: category.id,
        name: category.name,
        nightlyPrice: this.money(category.nightlyPrice),
        capacity: category.capacity,
        description: category.description,
        facilities: category.facilities,
        nights,
        total: this.total(category.nightlyPrice, nights),
        freeRooms,
      });
    }

    return {
      checkIn: this.formatDate(checkIn),
      checkOut: this.formatDate(checkOut),
      guests,
      nights,
      categories: available,
    };
  }

  async validateStay(
    query: AvailabilityQuery,
    now = new Date(),
    timezone?: string,
  ): Promise<ValidatedStay> {
    const checkIn = this.requireDate(query.checkIn, 'checkIn');
    const checkOut = this.requireDate(query.checkOut, 'checkOut');
    const guests = this.requireGuests(query.guests);

    if (checkOut.getTime() <= checkIn.getTime()) {
      this.rejectStay('CHECKOUT_NOT_AFTER', 'Check-out must be after check-in');
    }

    let hotelTimezone = timezone;

    if (hotelTimezone === undefined) {
      const settings = await this.prisma.hotelSettings.findUnique({
        where: { id: 1 },
        select: { timezone: true },
      });
      hotelTimezone = settings?.timezone ?? 'Asia/Dhaka';
    }

    const today = this.hotelToday(now, hotelTimezone);
    const nights = this.nightsBetween(checkIn, checkOut);

    if (checkIn.getTime() < today.getTime()) {
      this.rejectStay('CHECKIN_IN_PAST', 'Check-in must be today or later');
    }

    const latestCheckIn = this.addDays(today, MAX_DAYS_AHEAD);

    if (checkIn.getTime() > latestCheckIn.getTime()) {
      this.rejectStay('BEYOND_WINDOW', 'Check-in must be within 365 days');
    }

    if (nights > MAX_NIGHTS) {
      this.rejectStay('STAY_TOO_LONG', 'A stay can be at most 30 nights');
    }

    return {
      checkIn,
      checkOut,
      guests,
      nights,
    };
  }

  // Same half-open stay as the exclusion constraint: [check-in, check-out).
  // A room whose booking ends on the search check-in day is free.
  private async busyRoomIds(
    roomIds: number[],
    checkIn: Date,
    checkOut: Date,
  ): Promise<Set<number>> {
    if (roomIds.length === 0) {
      return new Set();
    }

    const rows = await this.prisma.$queryRaw<{ roomId: number }[]>`
      SELECT DISTINCT b.room_id AS "roomId"
      FROM bookings b
      WHERE b.room_id IN (${Prisma.join(roomIds)})
        AND b.status::text IN ('CONFIRMED', 'CHECKED_IN')
        AND b.stay && daterange(${this.formatDate(checkIn)}::date, ${this.formatDate(checkOut)}::date, '[)')
    `;

    return new Set(rows.map((row) => Number(row.roomId)));
  }

  private requireDate(value: string | undefined, field: string): Date {
    if (value === undefined || value.trim() === '') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: [`${field} is required`],
        error: 'Bad Request',
      });
    }

    const parsed = this.parseDate(value.trim());

    if (!parsed) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: [`${field} must be a date in YYYY-MM-DD form`],
        error: 'Bad Request',
      });
    }

    return parsed;
  }

  private requireGuests(value: string | undefined): number {
    if (value === undefined || value.trim() === '') {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: ['guests is required'],
        error: 'Bad Request',
      });
    }

    if (!/^[1-9]\d*$/.test(value.trim())) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: ['guests must be a whole number of at least 1'],
        error: 'Bad Request',
      });
    }

    return Number(value.trim());
  }

  private rejectStay(code: string, message: string): never {
    throw new UnprocessableEntityException({
      statusCode: 422,
      code,
      message,
      error: 'Unprocessable Entity',
    });
  }

  private parseDate(value: string): Date | null {
    const match = DATE_PATTERN.exec(value);

    if (!match) {
      return null;
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));

    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    return date;
  }

  private formatDate(date: Date): string {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private nightsBetween(checkIn: Date, checkOut: Date): number {
    return Math.round((checkOut.getTime() - checkIn.getTime()) / 86_400_000);
  }

  private addDays(date: Date, days: number): Date {
    const next = new Date(date.getTime());
    next.setUTCDate(next.getUTCDate() + days);
    return next;
  }

  private hotelToday(now: Date, timezone: string): Date {
    let zone = timezone;

    try {
      Intl.DateTimeFormat('en-CA', { timeZone: zone });
    } catch {
      zone = 'Asia/Dhaka';
    }

    const iso = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);

    return this.parseDate(iso) ?? this.parseDate('1970-01-01')!;
  }

  private money(value: Prisma.Decimal): string {
    return (Math.round(Number(value.toString()) * 100) / 100).toFixed(2);
  }

  private total(value: Prisma.Decimal, nights: number): string {
    const cents = Math.round(Number(value.toString()) * 100);
    return ((cents * nights) / 100).toFixed(2);
  }
}
