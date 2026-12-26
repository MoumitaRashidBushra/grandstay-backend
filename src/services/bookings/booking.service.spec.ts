import { jest } from '@jest/globals';
import { ConflictException, HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';

import { BookingService, SimulatedPaymentGateway } from './booking.service.js';

describe('SimulatedPaymentGateway', () => {
  const gateway = new SimulatedPaymentGateway();

  it('accepts the successful SRS test card', async () => {
    await expect(gateway.charge('4242 4242 4242 4242')).resolves.toEqual({
      cardLast4: '4242',
    });
  });

  it('declines the SRS decline test card', async () => {
    await expect(gateway.charge('4000 0000 0000 0002')).rejects.toMatchObject({
      status: 402,
      response: expect.objectContaining({ code: 'PAYMENT_DECLINED' }),
    });
  });
});

describe('BookingService', () => {
  const checkIn = new Date('2026-11-10T00:00:00.000Z');
  const checkOut = new Date('2026-11-13T00:00:00.000Z');
  const key = '9b2e5d10-77c4-4c1a-bf0e-3d5a8e2f6c41';

  const bookingDto = {
    categoryId: 2,
    checkIn: '2026-11-10',
    checkOut: '2026-11-13',
    guests: 2,
    leadGuest: {
      name: 'Rahim Uddin',
      mobile: '01711000001',
    },
    payment: {
      cardNumber: '4242424242424242',
      expiry: '12/28',
      cvc: '123',
      expectedTotal: '12000.00',
    },
  };

  const tx = {
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    hotelSettings: { findUnique: jest.fn() },
    roomCategory: { findUnique: jest.fn() },
    booking: { create: jest.fn() },
    payment: { create: jest.fn() },
    auditLog: { create: jest.fn() },
    idempotencyKey: { update: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn(),
    roomCategory: { findUnique: jest.fn() },
  };
  const availability = {
    search: jest.fn(),
    validateStay: jest.fn(),
  };
  const gateway = {
    charge: jest.fn(),
  };

  let service: BookingService;

  beforeEach(() => {
    jest.clearAllMocks();

    tx.$queryRaw
      .mockResolvedValueOnce([
        { requestHash: '', responseCode: null, responseBody: null },
      ])
      .mockResolvedValueOnce([{ id: 12, number: '202', floor: 2 }]);
    tx.$executeRaw.mockResolvedValue(1);
    tx.hotelSettings.findUnique.mockResolvedValue({ timezone: 'Asia/Dhaka' });
    tx.roomCategory.findUnique.mockResolvedValue({
      id: 2,
      name: 'Deluxe',
      nightlyPrice: new Prisma.Decimal('4000.00'),
      capacity: 3,
    });
    tx.booking.create.mockResolvedValue({
      id: 123n,
      status: 'CONFIRMED',
      confirmedAt: new Date('2026-11-05T06:00:00.000Z'),
    });
    tx.payment.create.mockResolvedValue({
      amount: new Prisma.Decimal('12000.00'),
      status: 'SUCCEEDED',
      cardLast4: '4242',
      paidAt: new Date('2026-11-05T06:00:00.000Z'),
    });
    tx.auditLog.create.mockResolvedValue({});
    tx.idempotencyKey.update.mockResolvedValue({});
    prisma.$transaction.mockImplementation(async (callback) =>
      (callback as (transaction: typeof tx) => Promise<unknown>)(tx),
    );
    availability.validateStay.mockResolvedValue({
      checkIn,
      checkOut,
      guests: 2,
      nights: 3,
    });
    gateway.charge.mockResolvedValue({ cardLast4: '4242' });
    service = new BookingService(
      prisma as never,
      availability as never,
      gateway,
    );
  });

  it('calculates three nights at 4,000 BDT and records booking and payment atomically', async () => {
    tx.$queryRaw.mockReset();
    tx.$queryRaw
      .mockResolvedValueOnce([
        {
          requestHash: expectedRequestHash(),
          responseCode: null,
          responseBody: null,
        },
      ])
      .mockResolvedValueOnce([{ id: 12, number: '202', floor: 2 }]);

    const result = await service.createBooking(bookingDto, '7', key);

    expect(result).toMatchObject({
      status: 'CONFIRMED',
      room: { number: '202', category: 'Deluxe' },
      nights: 3,
      nightlyPrice: '4000.00',
      total: '12000.00',
      payment: {
        status: 'SUCCEEDED',
        amount: '12000.00',
        cardLast4: '4242',
      },
    });
    expect(tx.booking.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          nightlyPrice: new Prisma.Decimal('4000.00'),
          totalAmount: new Prisma.Decimal('12000.00'),
        }),
      }),
    );
    expect(tx.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: new Prisma.Decimal('12000.00'),
          cardLast4: '4242',
        }),
      }),
    );
    expect(tx.idempotencyKey.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ responseCode: 201 }),
      }),
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('creates neither booking nor payment when the simulated card is declined', async () => {
    tx.$queryRaw.mockReset();
    tx.$queryRaw.mockResolvedValueOnce([
      {
        requestHash: expectedRequestHash('0002'),
        responseCode: null,
        responseBody: null,
      },
    ]);
    gateway.charge.mockRejectedValue(
      new HttpException({ code: 'PAYMENT_DECLINED' }, 402),
    );

    await expect(
      service.createBooking(
        {
          ...bookingDto,
          payment: {
            ...bookingDto.payment,
            cardNumber: '4000000000000002',
          },
        },
        '7',
        key,
      ),
    ).rejects.toMatchObject({ status: 402 });

    expect(tx.booking.create).not.toHaveBeenCalled();
    expect(tx.payment.create).not.toHaveBeenCalled();
    expect(tx.idempotencyKey.update).not.toHaveBeenCalled();
  });

  it('does not attempt payment or create records when the quoted total changed', async () => {
    tx.$queryRaw.mockReset();
    tx.$queryRaw.mockResolvedValueOnce([
      {
        requestHash: expectedRequestHash(),
        responseCode: null,
        responseBody: null,
      },
    ]);

    await expect(
      service.createBooking(
        {
          ...bookingDto,
          payment: { ...bookingDto.payment, expectedTotal: '11999.00' },
        },
        '7',
        key,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(gateway.charge).not.toHaveBeenCalled();
    expect(tx.booking.create).not.toHaveBeenCalled();
    expect(tx.payment.create).not.toHaveBeenCalled();
  });

  it('replays a successful idempotent response without charging or writing again', async () => {
    const previousResponse = {
      reference: 'GS-261110-4KQ7M',
      status: 'CONFIRMED',
      room: { number: '202', category: 'Deluxe', floor: 2 },
      checkIn: '2026-11-10',
      checkOut: '2026-11-13',
      nights: 3,
      guests: 2,
      nightlyPrice: '4000.00',
      total: '12000.00',
      payment: {
        status: 'SUCCEEDED',
        amount: '12000.00',
        cardLast4: '4242',
        paidAt: '2026-11-05T06:00:00.000Z',
      },
      confirmationUrl: '/api/v1/bookings/GS-261110-4KQ7M/confirmation.pdf',
    };
    tx.$queryRaw.mockReset();
    tx.$queryRaw.mockResolvedValueOnce([
      {
        requestHash: expectedRequestHash(),
        responseCode: 201,
        responseBody: previousResponse,
      },
    ]);

    await expect(service.createBooking(bookingDto, '7', key)).resolves.toEqual(
      previousResponse,
    );

    expect(gateway.charge).not.toHaveBeenCalled();
    expect(tx.booking.create).not.toHaveBeenCalled();
    expect(tx.payment.create).not.toHaveBeenCalled();
  });

  it('propagates a failure after booking and payment writes for transaction rollback', async () => {
    tx.$queryRaw.mockReset();
    tx.$queryRaw
      .mockResolvedValueOnce([
        {
          requestHash: expectedRequestHash(),
          responseCode: null,
          responseBody: null,
        },
      ])
      .mockResolvedValueOnce([{ id: 12, number: '202', floor: 2 }]);
    tx.auditLog.create.mockRejectedValue(new Error('audit write failed'));

    await expect(service.createBooking(bookingDto, '7', key)).rejects.toThrow(
      'audit write failed',
    );

    expect(tx.booking.create).toHaveBeenCalled();
    expect(tx.payment.create).toHaveBeenCalled();
    expect(tx.idempotencyKey.update).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  function expectedRequestHash(cardLast4 = '4242'): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          categoryId: 2,
          checkIn: '2026-11-10',
          checkOut: '2026-11-13',
          guests: 2,
          leadGuest: { name: 'Rahim Uddin', mobile: '01711000001' },
          expectedTotal: '12000.00',
          cardLast4,
        }),
      )
      .digest('hex');
  }
});
