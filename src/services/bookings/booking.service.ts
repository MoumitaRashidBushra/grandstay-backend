import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, RoomStatus } from '@prisma/client';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type {
  BookingQuoteDto,
  CreateBookingDto,
} from '../../dto/booking.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AvailabilityService } from '../rooms/availability.service.js';

export interface PaymentGateway {
  charge(cardNumber: string): Promise<{ cardLast4: string }>;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

@Injectable()
export class SimulatedPaymentGateway implements PaymentGateway {
  async charge(cardNumber: string): Promise<{ cardLast4: string }> {
    const normalizedCardNumber = cardNumber.replace(/\s/g, '');

    if (normalizedCardNumber === '4242424242424242') {
      return { cardLast4: '4242' };
    }

    if (normalizedCardNumber === '4000000000000002') {
      throw new HttpException(
        {
          statusCode: HttpStatus.PAYMENT_REQUIRED,
          code: 'PAYMENT_DECLINED',
          message: 'The simulated payment was declined',
          error: 'Payment Required',
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    throw new BadRequestException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: 'VALIDATION_FAILED',
      message: ['payment.cardNumber is not a supported test card'],
      error: 'Bad Request',
    });
  }
}

export interface BookingConfirmation {
  reference: string;
  status: 'CONFIRMED';
  room: {
    number: string;
    category: string;
    floor: number;
  };
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  nightlyPrice: string;
  total: string;
  payment: {
    status: 'SUCCEEDED';
    amount: string;
    cardLast4: string;
    paidAt: string;
  };
  confirmationUrl: string;
}

export interface CustomerBookingSummary {
  reference: string;
  status: 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'NO_SHOW';
  room: {
    number: string;
    category: string;
    floor: number;
  };
  customer: {
    name: string;
    mobile: string | null;
  };
  leadGuest: {
    name: string;
    mobile: string;
  };
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  nightlyPrice: string;
  totalAmount: string;
  confirmedAt: string;
}

const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

@Injectable()
export class BookingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly availabilityService: AvailabilityService,
    @Inject(PAYMENT_GATEWAY)
    private readonly paymentGateway: PaymentGateway,
  ) {}

  async quote(dto: BookingQuoteDto) {
    const availability = await this.availabilityService.search({
      checkIn: dto.checkIn,
      checkOut: dto.checkOut,
      guests: String(dto.guests),
    });

    const category = availability.categories.find(
      (item) => item.id === dto.categoryId,
    );

    if (!category) {
      const existingCategory = await this.prisma.roomCategory.findUnique({
        where: { id: dto.categoryId },
        select: { capacity: true },
      });

      if (!existingCategory) {
        throw new NotFoundException('Room category not found');
      }

      if (dto.guests > existingCategory.capacity) {
        throw new UnprocessableEntityException({
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          code: 'OVER_CAPACITY',
          message: 'Guest count exceeds the room category capacity',
          error: 'Unprocessable Entity',
        });
      }

      throw this.noLongerAvailable();
    }

    return {
      categoryId: category.id,
      category: category.name,
      checkIn: availability.checkIn,
      checkOut: availability.checkOut,
      nights: availability.nights,
      guests: dto.guests,
      leadGuest: dto.leadGuest,
      nightlyPrice: category.nightlyPrice,
      total: category.total,
    };
  }

  async getCustomerBookings(
    customerId: string,
  ): Promise<CustomerBookingSummary[]> {
    const bookings = await this.prisma.booking.findMany({
      where: { customerId: BigInt(customerId) },
      orderBy: { checkIn: 'desc' },
      select: {
        reference: true,
        status: true,
        checkIn: true,
        checkOut: true,
        nights: true,
        guests: true,
        leadGuestName: true,
        leadGuestMobile: true,
        nightlyPrice: true,
        totalAmount: true,
        confirmedAt: true,
        customer: {
          select: {
            fullName: true,
            mobile: true,
          },
        },
        room: {
          select: {
            number: true,
            floor: true,
            category: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    });

    return bookings.map((booking) => {
      const checkIn = this.formatDate(booking.checkIn);
      const checkOut = this.formatDate(booking.checkOut);

      return {
        reference: booking.reference,
        status: booking.status,
        room: {
          number: booking.room.number,
          category: booking.room.category.name,
          floor: booking.room.floor,
        },
        customer: {
          name: booking.customer.fullName,
          mobile: booking.customer.mobile,
        },
        leadGuest: {
          name: booking.leadGuestName,
          mobile: booking.leadGuestMobile,
        },
        checkIn,
        checkOut,
        nights:
          booking.nights ??
          Math.round(
            (booking.checkOut.getTime() - booking.checkIn.getTime()) /
              86_400_000,
          ),
        guests: booking.guests,
        nightlyPrice: booking.nightlyPrice.toFixed(2),
        totalAmount: booking.totalAmount.toFixed(2),
        confirmedAt: booking.confirmedAt.toISOString(),
      };
    });
  }

  async createBooking(
    dto: CreateBookingDto,
    customerId: string,
    idempotencyKey: string | undefined,
  ): Promise<BookingConfirmation> {
    const key = this.requireIdempotencyKey(idempotencyKey);
    const userId = BigInt(customerId);
    const requestHash = this.requestHash(dto);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO idempotency_keys (user_id, key, request_hash)
        VALUES (${userId}, ${key}::uuid, ${requestHash})
        ON CONFLICT (user_id, key) DO NOTHING
      `;

      const [keyRecord] = await tx.$queryRaw<
        {
          requestHash: string;
          responseCode: number | null;
          responseBody: Prisma.JsonValue | null;
        }[]
      >`
        SELECT request_hash AS "requestHash",
               response_code AS "responseCode",
               response_body AS "responseBody"
        FROM idempotency_keys
        WHERE user_id = ${userId} AND key = ${key}::uuid
        FOR UPDATE
      `;

      if (!keyRecord) {
        throw new InternalServerErrorException(
          'Unable to reserve the idempotency key',
        );
      }

      if (keyRecord.requestHash.trim() !== requestHash) {
        throw new ConflictException({
          statusCode: HttpStatus.CONFLICT,
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'This idempotency key was used for a different request',
          error: 'Conflict',
        });
      }

      if (keyRecord.responseBody !== null) {
        if (!this.isBookingConfirmation(keyRecord.responseBody)) {
          throw new InternalServerErrorException(
            'Stored idempotency response is invalid',
          );
        }

        return keyRecord.responseBody;
      }

      const settings = await tx.hotelSettings.findUnique({
        where: { id: 1 },
        select: { timezone: true },
      });

      const stay = await this.availabilityService.validateStay(
        {
          checkIn: dto.checkIn,
          checkOut: dto.checkOut,
          guests: String(dto.guests),
        },
        new Date(),
        settings?.timezone ?? 'Asia/Dhaka',
      );

      const category = await tx.roomCategory.findUnique({
        where: { id: dto.categoryId },
        select: {
          id: true,
          name: true,
          nightlyPrice: true,
          capacity: true,
        },
      });

      if (!category) {
        throw new NotFoundException('Room category not found');
      }

      if (dto.guests > category.capacity) {
        throw new UnprocessableEntityException({
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          code: 'OVER_CAPACITY',
          message: 'Guest count exceeds the room category capacity',
          error: 'Unprocessable Entity',
        });
      }

      const nightlyPrice = category.nightlyPrice;
      const total = nightlyPrice.mul(stay.nights);

      if (!this.isValidExpectedTotal(dto.payment.expectedTotal, total)) {
        throw new ConflictException({
          statusCode: HttpStatus.CONFLICT,
          code: 'PRICE_CHANGED',
          message: 'The booking price has changed; request a new quote',
          error: 'Conflict',
        });
      }

      const payment = await this.paymentGateway.charge(dto.payment.cardNumber);

      const [room] = await tx.$queryRaw<
        { id: number; number: string; floor: number }[]
      >`
        SELECT r.id, r.number, r.floor
        FROM rooms r
        WHERE r.category_id = ${category.id}
          AND r.status = ${RoomStatus.AVAILABLE}::room_status
          AND NOT EXISTS (
            SELECT 1
            FROM bookings b
            WHERE b.room_id = r.id
              AND b.status::text IN ('CONFIRMED', 'CHECKED_IN')
              AND b.stay && daterange(
                ${this.formatDate(stay.checkIn)}::date,
                ${this.formatDate(stay.checkOut)}::date,
                '[)'
              )
          )
        ORDER BY r.number
        LIMIT 1
        FOR UPDATE OF r SKIP LOCKED
      `;

      if (!room) {
        throw this.noLongerAvailable();
      }

      const reference = this.createReference(stay.checkIn);
      const booking = await tx.booking.create({
        data: {
          reference,
          customerId: userId,
          roomId: room.id,
          checkIn: stay.checkIn,
          checkOut: stay.checkOut,
          guests: dto.guests,
          leadGuestName: dto.leadGuest.name,
          leadGuestMobile: dto.leadGuest.mobile,
          nightlyPrice,
          totalAmount: total,
        },
        select: {
          id: true,
          status: true,
          confirmedAt: true,
        },
      });

      const recordedPayment = await tx.payment.create({
        data: {
          bookingId: booking.id,
          amount: total,
          cardLast4: payment.cardLast4,
        },
        select: {
          amount: true,
          status: true,
          cardLast4: true,
          paidAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'BOOKING_CONFIRMED',
          entityType: 'BOOKING',
          entityId: booking.id,
          beforeData: Prisma.JsonNull,
          afterData: {
            reference,
            roomId: room.id,
            checkIn: this.formatDate(stay.checkIn),
            checkOut: this.formatDate(stay.checkOut),
            nights: stay.nights,
            nightlyPrice: nightlyPrice.toFixed(2),
            total: total.toFixed(2),
            status: booking.status,
          },
          requestId: randomUUID(),
        },
      });

      const result: BookingConfirmation = {
        reference,
        status: 'CONFIRMED',
        room: {
          number: room.number,
          category: category.name,
          floor: room.floor,
        },
        checkIn: this.formatDate(stay.checkIn),
        checkOut: this.formatDate(stay.checkOut),
        nights: stay.nights,
        guests: dto.guests,
        nightlyPrice: nightlyPrice.toFixed(2),
        total: total.toFixed(2),
        payment: {
          status: 'SUCCEEDED',
          amount: recordedPayment.amount.toFixed(2),
          cardLast4: recordedPayment.cardLast4,
          paidAt: recordedPayment.paidAt.toISOString(),
        },
        confirmationUrl: `/api/v1/bookings/${reference}/confirmation.pdf`,
      };

      await tx.idempotencyKey.update({
        where: {
          userId_key: {
            userId,
            key,
          },
        },
        data: {
          responseCode: HttpStatus.CREATED,
          responseBody: {
            ...result,
          } satisfies Prisma.InputJsonObject,
        },
      });

      return result;
    });
  }

  private requireIdempotencyKey(key: string | undefined): string {
    if (!key) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Idempotency-Key header is required',
        error: 'Bad Request',
      });
    }

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        key,
      )
    ) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_FAILED',
        message: ['Idempotency-Key must be a UUID'],
        error: 'Bad Request',
      });
    }

    return key.toLowerCase();
  }

  private requestHash(dto: CreateBookingDto): string {
    const canonicalRequest = {
      categoryId: dto.categoryId,
      checkIn: dto.checkIn,
      checkOut: dto.checkOut,
      guests: dto.guests,
      leadGuest: {
        name: dto.leadGuest.name,
        mobile: dto.leadGuest.mobile,
      },
      expectedTotal: dto.payment.expectedTotal,
      cardLast4: dto.payment.cardNumber.replace(/\s/g, '').slice(-4),
    };

    return createHash('sha256')
      .update(JSON.stringify(canonicalRequest))
      .digest('hex');
  }

  private isValidExpectedTotal(
    expectedTotal: string,
    calculatedTotal: Prisma.Decimal,
  ): boolean {
    if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(expectedTotal)) {
      return false;
    }

    return new Prisma.Decimal(expectedTotal).equals(calculatedTotal);
  }

  private noLongerAvailable(): ConflictException {
    return new ConflictException({
      statusCode: HttpStatus.CONFLICT,
      code: 'NO_LONGER_AVAILABLE',
      message: 'This room type is no longer available for your dates',
      error: 'Conflict',
    });
  }

  private createReference(checkIn: Date): string {
    const date = this.formatDate(checkIn).slice(2).replace(/-/g, '');
    const suffix = Array.from(
      randomBytes(5),
      (byte) => REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length],
    ).join('');

    return `GS-${date}-${suffix}`;
  }

  private formatDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private isBookingConfirmation(
    value: Prisma.JsonValue,
  ): value is Prisma.JsonObject & BookingConfirmation {
    if (
      value === null ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      value.status !== 'CONFIRMED' ||
      typeof value.reference !== 'string' ||
      typeof value.checkIn !== 'string' ||
      typeof value.checkOut !== 'string' ||
      typeof value.nights !== 'number' ||
      typeof value.guests !== 'number' ||
      typeof value.nightlyPrice !== 'string' ||
      typeof value.total !== 'string' ||
      typeof value.confirmationUrl !== 'string'
    ) {
      return false;
    }

    const room = value.room;
    const payment = value.payment;

    return (
      room !== null &&
      typeof room === 'object' &&
      !Array.isArray(room) &&
      typeof room.number === 'string' &&
      typeof room.category === 'string' &&
      typeof room.floor === 'number' &&
      payment !== null &&
      typeof payment === 'object' &&
      !Array.isArray(payment) &&
      payment.status === 'SUCCEEDED' &&
      typeof payment.amount === 'string' &&
      typeof payment.cardLast4 === 'string' &&
      typeof payment.paidAt === 'string'
    );
  }
}
