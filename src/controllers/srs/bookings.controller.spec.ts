import { jest } from '@jest/globals';
import {
  ForbiddenException,
  NotFoundException,
  NotImplementedException,
  StreamableFile,
} from '@nestjs/common';

jest.unstable_mockModule('@prisma/client', () => ({
  Prisma: {
    JsonNull: null,
    join: jest.fn(),
  },
  RoomStatus: {
    AVAILABLE: 'AVAILABLE',
  },
  UserRole: {
    ADMIN: 'ADMIN',
    RECEPTIONIST: 'RECEPTIONIST',
    CUSTOMER: 'CUSTOMER',
  },
  PrismaClient: class {},
}));

jest.unstable_mockModule('pdfmake/js/index.js', () => ({
  default: {
    setFonts: jest.fn(),
    createPdf: jest.fn(() => ({
      getBuffer: jest.fn().mockResolvedValue(Buffer.from('%PDF-test')),
    })),
  },
}));
const { BookingsController } = await import('./bookings.controller.js');

describe('BookingsController', () => {
  const prismaMock = {
    booking: {
      findUnique: jest.fn(),
    },
  };

  const confirmationServiceMock = {
    generateConfirmationPdf: jest.fn(),
  };

  const bookingServiceMock = {
    quote: jest.fn(),
    createBooking: jest.fn(),
    getCustomerBookings: jest.fn(),
  };

  let controller: BookingsController;

  const reqFor = (role: string, sub = '7') =>
    ({ user: { role, sub, email: 'a@b.c' } }) as never;

  beforeEach(() => {
    jest.clearAllMocks();

    controller = new BookingsController(
      prismaMock as never,
      confirmationServiceMock as never,
      bookingServiceMock as never,
    );
  });

  describe('booking endpoints', () => {
    it('delegates quote requests to the booking service', async () => {
      bookingServiceMock.quote.mockResolvedValue({ total: '12000.00' });

      await expect(controller.quote({} as never)).resolves.toEqual({
        total: '12000.00',
      });
      expect(bookingServiceMock.quote).toHaveBeenCalledWith({});
    });

    it('passes the customer and idempotency key to booking confirmation', async () => {
      bookingServiceMock.createBooking.mockResolvedValue({
        reference: 'GS-261110-4KQ7M',
      });

      await expect(
        controller.createBooking(
          {} as never,
          reqFor('CUSTOMER'),
          '9b2e5d10-77c4-4c1a-bf0e-3d5a8e2f6c41',
        ),
      ).resolves.toEqual({ reference: 'GS-261110-4KQ7M' });

      expect(bookingServiceMock.createBooking).toHaveBeenCalledWith(
        {},
        '7',
        '9b2e5d10-77c4-4c1a-bf0e-3d5a8e2f6c41',
      );
    });
  });

  describe('customer booking history', () => {
    it('returns bookings for the authenticated customer', async () => {
      bookingServiceMock.getCustomerBookings.mockResolvedValue([
        { reference: 'GS-261110-4KQ7M' },
      ]);

      await expect(
        controller.getMyBookings(reqFor('CUSTOMER', '7')),
      ).resolves.toEqual([{ reference: 'GS-261110-4KQ7M' }]);

      expect(bookingServiceMock.getCustomerBookings).toHaveBeenCalledWith('7');
    });
  });

  describe('getBooking', () => {
    it('forbids an unknown role', async () => {
      await expect(
        controller.getBooking('REF', reqFor('GUEST')),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prismaMock.booking.findUnique).not.toHaveBeenCalled();
    });

    it('returns 404 when the booking does not exist', async () => {
      prismaMock.booking.findUnique.mockResolvedValue(null);

      await expect(
        controller.getBooking('REF', reqFor('ADMIN')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 404 when a customer asks for another customer booking', async () => {
      prismaMock.booking.findUnique.mockResolvedValue({ customerId: 99n });

      await expect(
        controller.getBooking('REF', reqFor('CUSTOMER', '7')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('allows a customer to reach their own booking', async () => {
      prismaMock.booking.findUnique.mockResolvedValue({ customerId: 7n });

      await expect(
        controller.getBooking('REF', reqFor('CUSTOMER', '7')),
      ).rejects.toBeInstanceOf(NotImplementedException);
    });

    it('allows staff to reach any booking', async () => {
      prismaMock.booking.findUnique.mockResolvedValue({ customerId: 99n });

      await expect(
        controller.getBooking('REF', reqFor('RECEPTIONIST')),
      ).rejects.toBeInstanceOf(NotImplementedException);
    });
  });

  describe('getConfirmation', () => {
    const response = {
      setHeader: jest.fn(),
    };

    beforeEach(() => {
      response.setHeader.mockClear();
      confirmationServiceMock.generateConfirmationPdf.mockResolvedValue(
        Buffer.from('%PDF-test'),
      );
    });

    it('generates a PDF for an admin', async () => {
      const result = await controller.getConfirmation(
        'REF',
        reqFor('ADMIN'),
        response,
      );

      expect(result).toBeInstanceOf(StreamableFile);

      expect(
        confirmationServiceMock.generateConfirmationPdf,
      ).toHaveBeenCalledWith('REF', undefined);
    });

    it('generates a PDF for a receptionist', async () => {
      await controller.getConfirmation('REF', reqFor('RECEPTIONIST'), response);

      expect(
        confirmationServiceMock.generateConfirmationPdf,
      ).toHaveBeenCalledWith('REF', undefined);
    });

    it('passes the customer ID to the PDF service', async () => {
      await controller.getConfirmation(
        'REF',
        reqFor('CUSTOMER', '7'),
        response,
      );

      expect(
        confirmationServiceMock.generateConfirmationPdf,
      ).toHaveBeenCalledWith('REF', '7');
    });

    it('sets PDF response headers', async () => {
      await controller.getConfirmation('REF', reqFor('ADMIN'), response);

      expect(response.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'application/pdf',
      );

      expect(response.setHeader).toHaveBeenCalledWith(
        'Content-Disposition',
        'attachment; filename="confirmation-REF.pdf"',
      );
    });

    it('propagates booking not found errors from the PDF service', async () => {
      confirmationServiceMock.generateConfirmationPdf.mockRejectedValue(
        new NotFoundException('Booking not found'),
      );

      await expect(
        controller.getConfirmation('REF', reqFor('CUSTOMER'), response),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('cancelBooking', () => {
    const cancel = (req: never) => controller.cancelBooking('REF', req, 'key');

    it('forbids a receptionist', async () => {
      await expect(cancel(reqFor('RECEPTIONIST'))).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      expect(prismaMock.booking.findUnique).not.toHaveBeenCalled();
    });

    it('returns 404 when the booking does not exist', async () => {
      prismaMock.booking.findUnique.mockResolvedValue(null);

      await expect(cancel(reqFor('ADMIN'))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('returns 404 for another customer booking', async () => {
      prismaMock.booking.findUnique.mockResolvedValue({ customerId: 99n });

      await expect(cancel(reqFor('CUSTOMER', '7'))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('does not implement customer cancellation yet', async () => {
      prismaMock.booking.findUnique.mockResolvedValue({ customerId: 7n });

      await expect(cancel(reqFor('CUSTOMER', '7'))).rejects.toBeInstanceOf(
        NotImplementedException,
      );
    });

    it('does not implement admin cancellation yet', async () => {
      prismaMock.booking.findUnique.mockResolvedValue({ customerId: 99n });

      await expect(cancel(reqFor('ADMIN'))).rejects.toBeInstanceOf(
        NotImplementedException,
      );
    });
  });
});
