import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  NotImplementedException,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { Roles } from '../../auth/decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../../auth/guards/jwt-auth.guard.js';
import { BookingQuoteDto, CreateBookingDto } from '../../dto/booking.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { BookingService } from '../../services/bookings/booking.service.js';
import { BookingConfirmationService } from '../../services/bookings/booking-confirmation.service.js';

@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingConfirmationService: BookingConfirmationService,
    private readonly bookingService: BookingService,
  ) {}

  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.CUSTOMER)
  quote(@Body() body: BookingQuoteDto) {
    return this.bookingService.quote(body);
  }

  @Post()
  @Roles(UserRole.CUSTOMER)
  createBooking(
    @Body() body: CreateBookingDto,
    @Req() request: AuthenticatedRequest,
    @Headers('Idempotency-Key') idempotencyKey: string | undefined,
  ) {
    return this.bookingService.createBooking(
      body,
      request.user.sub,
      idempotencyKey,
    );
  }

  @Get()
  @Roles(UserRole.CUSTOMER)
  getMyBookings(@Query() _query: unknown): never {
    throw new NotImplementedException(
      'Customer booking history is not implemented yet',
    );
  }

  @Get(':reference/confirmation.pdf')
  @Roles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.CUSTOMER)
  async getConfirmation(
    @Param('reference') reference: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true })
    response: { setHeader: (name: string, value: string) => void },
  ): Promise<StreamableFile> {
    const customerId =
      request.user.role === UserRole.CUSTOMER ? request.user.sub : undefined;

    const pdfBuffer =
      await this.bookingConfirmationService.generateConfirmationPdf(
        reference,
        customerId,
      );

    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="confirmation-${reference}.pdf"`,
    );

    return new StreamableFile(pdfBuffer);
  }

  @Get(':reference')
  @Roles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.CUSTOMER)
  async getBooking(
    @Param('reference') reference: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<never> {
    await this.assertBookingReadAccess(reference, request);
    throw new NotImplementedException('Booking detail is not implemented yet');
  }

  @Post(':reference/cancel')
  @Roles(UserRole.ADMIN, UserRole.CUSTOMER)
  async cancelBooking(
    @Param('reference') reference: string,
    @Req() request: AuthenticatedRequest,
    @Headers('Idempotency-Key') _idempotencyKey: string,
  ): Promise<never> {
    const role = request.user.role;

    if (role !== UserRole.ADMIN && role !== UserRole.CUSTOMER) {
      throw new ForbiddenException('Forbidden');
    }

    const booking = await this.prisma.booking.findUnique({
      where: { reference },
      select: { customerId: true },
    });

    if (
      !booking ||
      (role === UserRole.CUSTOMER &&
        booking.customerId.toString() !== request.user.sub)
    ) {
      // Do not reveal whether another customer's booking exists.
      throw new NotFoundException('Booking not found');
    }

    throw new NotImplementedException(
      'Booking cancellation/refund is not implemented yet',
    );
  }

  private async assertBookingReadAccess(
    reference: string,
    request: AuthenticatedRequest,
  ): Promise<void> {
    const role = request.user.role;

    if (
      ![UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.CUSTOMER].includes(role)
    ) {
      throw new ForbiddenException('Forbidden');
    }

    const booking = await this.prisma.booking.findUnique({
      where: { reference },
      select: { customerId: true },
    });

    if (
      !booking ||
      (role === UserRole.CUSTOMER &&
        booking.customerId.toString() !== request.user.sub)
    ) {
      // A customer receives 404 for another customer's booking.
      throw new NotFoundException('Booking not found');
    }
  }
}
