import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { resolve } from 'node:path';
import pdfmake from 'pdfmake/js/index.js';

import { PrismaService } from '../../prisma/prisma.service.js';

function formatBookingDate(value: Date, timezone: string): string {
  const dateOnly = value.toISOString().slice(0, 10);
  const stableDate = new Date(`${dateOnly}T12:00:00.000Z`);

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: timezone,
  }).format(stableDate);
}

function formatTimestamp(value: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(value);
}

// Hotel check-in and check-out are stored as PostgreSQL TIME values.
function formatHotelTime(value: Date): string {
  return value.toISOString().slice(11, 16);
}

@Injectable()
export class BookingConfirmationService {
  constructor(private readonly prisma: PrismaService) {}

  // Generates a booking confirmation PDF after checking booking ownership.
  async generateConfirmationPdf(
    reference: string,
    customerId?: string,
  ): Promise<Buffer> {
    const booking = await this.prisma.booking.findUnique({
      where: { reference },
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

    if (
      !booking ||
      (customerId !== undefined && booking.customerId.toString() !== customerId)
    ) {
      throw new NotFoundException('Booking not found');
    }

    if (!booking.payment) {
      throw new InternalServerErrorException(
        'Booking payment has not been recorded',
      );
    }

    const settings = await this.prisma.hotelSettings.findUnique({
      where: { id: 1 },
    });

    if (!settings) {
      throw new NotFoundException('Hotel settings have not been configured');
    }

    const fontDirectory = resolve(
      process.cwd(),
      'node_modules',
      'pdfmake',
      'fonts',
      'Roboto',
    );

    pdfmake.setFonts({
      Roboto: {
        normal: resolve(fontDirectory, 'Roboto-Regular.ttf'),
        bold: resolve(fontDirectory, 'Roboto-Medium.ttf'),
        italics: resolve(fontDirectory, 'Roboto-Italic.ttf'),
        bolditalics: resolve(fontDirectory, 'Roboto-MediumItalic.ttf'),
      },
    });

    const guestName = booking.leadGuestName || booking.customer.fullName;
    const guestMobile = booking.leadGuestMobile || booking.customer.mobile;
    const checkinTime = formatHotelTime(settings.checkinTime);
    const checkoutTime = formatHotelTime(settings.checkoutTime);

    const documentDefinition = {
      pageSize: 'A4',
      pageMargins: [45, 50, 45, 50],
      defaultStyle: {
        font: 'Roboto',
        fontSize: 10,
      },
      styles: {
        hotelName: {
          fontSize: 20,
          bold: true,
          alignment: 'center',
          margin: [0, 0, 0, 5],
        },
        hotelDetails: {
          alignment: 'center',
          fontSize: 9,
          color: '#555555',
        },
        title: {
          fontSize: 17,
          bold: true,
          alignment: 'center',
          margin: [0, 25, 0, 15],
        },
        section: {
          fontSize: 12,
          bold: true,
          margin: [0, 15, 0, 8],
        },
        reference: {
          fontSize: 13,
          bold: true,
          color: '#17365D',
        },
        footer: {
          fontSize: 9,
          color: '#666666',
          alignment: 'center',
          margin: [0, 25, 0, 0],
        },
      },
      content: [
        { text: settings.name, style: 'hotelName' },
        { text: settings.address, style: 'hotelDetails' },
        {
          text: `Phone: ${settings.phone} | Email: ${settings.email}`,
          style: 'hotelDetails',
        },
        {
          text: `Check-in from ${checkinTime} | Check-out by ${checkoutTime}`,
          style: 'hotelDetails',
        },
        { text: 'BOOKING CONFIRMATION', style: 'title' },
        {
          text: `Booking Reference: ${booking.reference}`,
          style: 'reference',
        },
        { text: 'Guest Information', style: 'section' },
        {
          table: {
            widths: ['35%', '*'],
            body: [
              ['Guest Name', guestName],
              ['Contact Number', guestMobile],
              ['Email', booking.customer.email],
              ['Number of Guests', String(booking.guests)],
            ],
          },
          layout: 'lightHorizontalLines',
        },
        { text: 'Stay Information', style: 'section' },
        {
          table: {
            widths: ['35%', '*'],
            body: [
              ['Room Number', String(booking.room.number)],
              ['Room Category', booking.room.category.name],
              [
                'Check-in Date',
                `${formatBookingDate(booking.checkIn, settings.timezone)} from ${checkinTime}`,
              ],
              [
                'Check-out Date',
                `${formatBookingDate(booking.checkOut, settings.timezone)} by ${checkoutTime}`,
              ],
              ['Number of Nights', String(booking.nights)],
              ['Hotel Timezone', settings.timezone],
            ],
          },
          layout: 'lightHorizontalLines',
        },
        { text: 'Payment Summary', style: 'section' },
        {
          table: {
            widths: ['35%', '*'],
            body: [
              ['Nightly Rate', `BDT ${booking.nightlyPrice.toString()}`],
              ['Total Amount', `BDT ${booking.totalAmount.toString()}`],
              ['Payment Status', booking.payment.status],
              ['Booking Status', booking.status],
            ],
          },
          layout: 'lightHorizontalLines',
        },
        ...(booking.confirmedAt
          ? [
              {
                text: `Confirmed on: ${formatTimestamp(
                  booking.confirmedAt,
                  settings.timezone,
                )}`,
                margin: [0, 12, 0, 0],
              },
            ]
          : []),
        {
          text: 'Thank you for choosing our hotel. We look forward to welcoming you.',
          style: 'footer',
        },
      ],
    };

    const pdfDocument = pdfmake.createPdf(documentDefinition);
    return pdfDocument.getBuffer();
  }
}
