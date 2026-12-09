import { jest } from '@jest/globals';
import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
jest.unstable_mockModule('pdfmake/js/index.js', () => ({
  default: {
    setFonts: jest.fn(),
    createPdf: jest.fn(() => ({
      getBuffer: jest.fn().mockResolvedValue(Buffer.from('%PDF-test')),
    })),
  },
}));

const { default: pdfmake } = await import('pdfmake/js/index.js');

const { BookingConfirmationService } = await import('./booking-confirmation.service.js');

describe('BookingConfirmationService', () => {
  const prismaMock = {
    booking: {
      findUnique: jest.fn(),
    },
    hotelSettings: {
      findUnique: jest.fn(),
    },
  };

  let service: BookingConfirmationService;

  const bookingFixture = {
    reference: 'GST20261130001',
    customerId: 7n,
    customer: {
      fullName: 'Test Customer',
      email: 'customer@example.com',
      mobile: '+8801700000000',
    },
    room: {
      number: 101,
      category: {
        name: 'Deluxe',
      },
    },
    leadGuestName: 'Test Guest',
    leadGuestMobile: '+8801700000000',
    checkIn: new Date('2026-12-01T00:00:00.000Z'),
    checkOut: new Date('2026-12-03T00:00:00.000Z'),
    nights: 2,
    guests: 2,
    nightlyPrice: { toString: () => '4000.00' },
    totalAmount: { toString: () => '8000.00' },
    payment: { status: 'SUCCEEDED' },
    status: 'CONFIRMED',
    confirmedAt: new Date('2026-11-30T06:00:00.000Z'),
  };

  const settingsFixture = {
    id: 1,
    name: 'GrandStay Hotel',
    address: 'Dhaka, Bangladesh',
    phone: '+8801700000000',
    email: 'info@grandstay.com',
    checkinTime: new Date('1970-01-01T14:00:00.000Z'),
    checkoutTime: new Date('1970-01-01T12:00:00.000Z'),
    timezone: 'Asia/Dhaka',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BookingConfirmationService(prismaMock as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('generates a valid PDF confirmation for a staff member', async () => {
    prismaMock.booking.findUnique.mockResolvedValue(bookingFixture);
    prismaMock.hotelSettings.findUnique.mockResolvedValue(settingsFixture);

    const result = await service.generateConfirmationPdf('GST20261130001');

    expect(Buffer.isBuffer(result)).toBe(true);
    expect(result.subarray(0, 5).toString()).toBe('%PDF-');

    expect(prismaMock.booking.findUnique).toHaveBeenCalledWith({
      where: { reference: 'GST20261130001' },
      include: {
        customer: {
          select: {
            fullName: true,
            email: true,
            mobile: true,
          },
        },
        room: {
          include: {
            category: {
              select: {
                name: true,
              },
            },
          },
        },
        payment: {
          select: {
            status: true,
          },
        },
      },
    });

    expect(prismaMock.hotelSettings.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
    });
  });

  it('includes configured hotel times and payment status in the PDF', async () => {
    prismaMock.booking.findUnique.mockResolvedValue(bookingFixture);
    prismaMock.hotelSettings.findUnique.mockResolvedValue(settingsFixture);
    const createPdf = jest.spyOn(pdfmake, 'createPdf').mockReturnValue({
      getBuffer: jest.fn().mockResolvedValue(Buffer.from('%PDF-test')),
    });

    await service.generateConfirmationPdf('GST20261130001');

    const definition = createPdf.mock.calls[0][0];
    const content = JSON.stringify(definition.content);
    expect(content).toContain('Check-in from 14:00');
    expect(content).toContain('Check-out by 12:00');
    expect(content).toContain('Payment Status');
    expect(content).toContain('SUCCEEDED');
  });

  it('generates a PDF for the booking owner', async () => {
    prismaMock.booking.findUnique.mockResolvedValue(bookingFixture);
    prismaMock.hotelSettings.findUnique.mockResolvedValue(settingsFixture);

    const result = await service.generateConfirmationPdf('GST20261130001', '7');

    expect(result.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('returns 404 when the booking does not exist', async () => {
    prismaMock.booking.findUnique.mockResolvedValue(null);

    await expect(
      service.generateConfirmationPdf('UNKNOWN'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prismaMock.hotelSettings.findUnique).not.toHaveBeenCalled();
  });

  it('returns 404 when another customer requests the booking', async () => {
    prismaMock.booking.findUnique.mockResolvedValue(bookingFixture);

    await expect(
      service.generateConfirmationPdf('GST20261130001', '99'),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prismaMock.hotelSettings.findUnique).not.toHaveBeenCalled();
  });

  it('returns 404 when hotel settings are not configured', async () => {
    prismaMock.booking.findUnique.mockResolvedValue(bookingFixture);
    prismaMock.hotelSettings.findUnique.mockResolvedValue(null);

    await expect(
      service.generateConfirmationPdf('GST20261130001'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('fails when the booking has no payment record', async () => {
    prismaMock.booking.findUnique.mockResolvedValue({
      ...bookingFixture,
      payment: null,
    });

    await expect(
      service.generateConfirmationPdf('GST20261130001'),
    ).rejects.toBeInstanceOf(InternalServerErrorException);

    expect(prismaMock.hotelSettings.findUnique).not.toHaveBeenCalled();
  });
});
