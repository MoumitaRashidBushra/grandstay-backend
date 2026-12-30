import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';

import {
  AdminReportsController,
  AdminRoomsController,
} from '../controllers/srs/admin.controller.js';

import {
  AdminCustomersController,
  AdminStaffController,
} from '../controllers/srs/admin-staff.controller.js';

import {
  AvailabilityController,
  CategoriesController,
  SettingsController,
} from '../controllers/srs/public-catalog.controller.js';

import { BookingsController } from '../controllers/srs/bookings.controller.js';
import { DeskController } from '../controllers/srs/desk.controller.js';
import { InvoicesController } from '../controllers/srs/invoices.controller.js';

import {
  HealthController,
  RegistrationSkeletonController,
} from '../controllers/srs/misc.controller.js';

import { BookingConfirmationService } from '../services/bookings/booking-confirmation.service.js';
import {
  BookingService,
  PAYMENT_GATEWAY,
  SimulatedPaymentGateway,
} from '../services/bookings/booking.service.js';
import { AvailabilityService } from '../services/rooms/availability.service.js';
import { RoomCategoryService } from '../services/rooms/room-category.service.js';
import { RoomStatusService } from '../services/rooms/room-status.service.js';
import { RoomsService } from '../services/rooms/rooms.service.js';
import { SettingsService } from '../services/settings/settings.service.js';
import { StaffService } from '../services/staff/staff.service.js';

@Module({
  imports: [PrismaModule, AuthModule],
  providers: [
    StaffService,
    SettingsService,
    BookingService,
    SimulatedPaymentGateway,
    { provide: PAYMENT_GATEWAY, useExisting: SimulatedPaymentGateway },
    BookingConfirmationService,
    AvailabilityService,
    RoomCategoryService,
    RoomsService,
    RoomStatusService,
  ],
  controllers: [
    SettingsController,
    CategoriesController,
    AvailabilityController,
    AdminStaffController,
    AdminCustomersController,
    AdminRoomsController,
    AdminReportsController,
    DeskController,
    BookingsController,
    InvoicesController,
    RegistrationSkeletonController,
    HealthController,
  ],
})
export class SrsEndpointsModule {}
