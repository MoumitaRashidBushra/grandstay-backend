import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus, RoomStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class RoomStatusService {
  constructor(private readonly prisma: PrismaService) {}

  async transition(
    roomId: number,
    nextStatus: RoomStatus,
    statusNote: string | undefined,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.room.findUnique({
        where: { id: roomId },
        include: { category: true },
      });

      if (!existing) {
        throw new NotFoundException('Room not found');
      }

      if (existing.status === RoomStatus.RETIRED) {
        throw new BadRequestException('A retired room cannot be reactivated');
      }

      if (existing.status === nextStatus) {
        throw new BadRequestException('Room already has this status');
      }

      const allowedTransitions: Record<RoomStatus, RoomStatus[]> = {
        AVAILABLE: [RoomStatus.MAINTENANCE, RoomStatus.RETIRED],
        MAINTENANCE: [RoomStatus.AVAILABLE, RoomStatus.RETIRED],
        RETIRED: [],
      };

      if (!allowedTransitions[existing.status].includes(nextStatus)) {
        throw new BadRequestException('Invalid room status transition');
      }

      const updated = await tx.room.update({
        where: { id: roomId },
        data: {
          status: nextStatus,
          statusNote:
            nextStatus === RoomStatus.AVAILABLE
              ? null
              : (statusNote ?? existing.statusNote),
        },
        include: { category: true },
      });

      let futureConfirmedBookings: {
        reference: string;
        leadGuestName: string;
        checkIn: Date;
        checkOut: Date;
      }[] = [];

      if (nextStatus === RoomStatus.MAINTENANCE) {
        const settings = await tx.hotelSettings.findUnique({
          where: { id: 1 },
          select: { timezone: true },
        });

        const timezone = settings?.timezone ?? 'Asia/Dhaka';

        const todayInHotel = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());

        const today = new Date(`${todayInHotel}T00:00:00.000Z`);

        futureConfirmedBookings = await tx.booking.findMany({
          where: {
            roomId,
            status: BookingStatus.CONFIRMED,
            checkIn: { gte: today },
          },
          select: {
            reference: true,
            leadGuestName: true,
            checkIn: true,
            checkOut: true,
          },
          orderBy: { checkIn: 'asc' },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: BigInt(actorId),
          action: 'ROOM_STATUS_CHANGED',
          entityType: 'ROOM',
          entityId: BigInt(roomId),
          beforeData: {
            status: existing.status,
            statusNote: existing.statusNote,
          },
          afterData: {
            status: updated.status,
            statusNote: updated.statusNote,
          },
          requestId: randomUUID(),
        },
      });

      return {
        ...updated,
        warnings:
          nextStatus === RoomStatus.MAINTENANCE
            ? { futureConfirmedBookings }
            : undefined,
      };
    });
  }
}
