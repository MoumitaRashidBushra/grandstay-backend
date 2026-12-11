import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BookingStatus, Prisma, RoomStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import {
  CreateRoomDto,
  ListRoomsQueryDto,
  UpdateRoomDto,
} from '../../dto/room.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RoomStatusService } from './room-status.service.js';

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roomStatusService: RoomStatusService,
  ) {}

  async list(query: ListRoomsQueryDto) {
    const rooms = await this.prisma.room.findMany({
      where: {
        ...(query.number
          ? { number: { contains: query.number, mode: 'insensitive' } }
          : {}),
        ...(query.categoryId !== undefined
          ? { categoryId: query.categoryId }
          : {}),
        ...(query.floor !== undefined ? { floor: query.floor } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: {
        category: {
          select: {
            id: true,
            name: true,
            nightlyPrice: true,
            capacity: true,
          },
        },
        bookings: {
          where: { status: BookingStatus.CHECKED_IN },
          select: { id: true },
          take: 1,
        },
        _count: {
          select: { bookings: true },
        },
      },
      orderBy: [{ floor: 'asc' }, { number: 'asc' }],
    });

    return rooms.map(({ bookings, _count, ...room }) => ({
      ...room,
      bookingCount: _count.bookings,
      occupied: bookings.length > 0,
    }));
  }

  async getById(id: string) {
    const roomId = this.parseId(id);

    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      include: {
        category: true,
        bookings: {
          select: {
            reference: true,
            leadGuestName: true,
            checkIn: true,
            checkOut: true,
            status: true,
          },
          orderBy: { checkIn: 'desc' },
        },
      },
    });

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    return room;
  }

  async create(dto: CreateRoomDto, actorId: string) {
    const category = await this.prisma.roomCategory.findUnique({
      where: { id: dto.categoryId },
    });

    if (!category) {
      throw new NotFoundException('Room category not found');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const room = await tx.room.create({
          data: {
            number: dto.number,
            categoryId: dto.categoryId,
            floor: dto.floor,
          },
          include: { category: true },
        });

        await tx.auditLog.create({
          data: {
            actorId: BigInt(actorId),
            action: 'ROOM_CREATED',
            entityType: 'ROOM',
            entityId: BigInt(room.id),
            beforeData: Prisma.JsonNull,
            afterData: {
              number: room.number,
              categoryId: room.categoryId,
              floor: room.floor,
              status: room.status,
            },
            requestId: randomUUID(),
          },
        });

        return room;
      });
    } catch (error) {
      this.handleRoomWriteError(error);
    }
  }

  async update(id: string, dto: UpdateRoomDto, actorId: string) {
    const roomId = this.parseId(id);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.room.findUnique({
          where: { id: roomId },
          include: { category: true },
        });

        if (!existing) {
          throw new NotFoundException('Room not found');
        }

        if (!Object.values(dto).some((value) => value !== undefined)) {
          throw new BadRequestException(
            'At least one room field must be provided',
          );
        }

        if (
          dto.categoryId !== undefined &&
          dto.categoryId !== existing.categoryId
        ) {
          const bookingCount = await tx.booking.count({
            where: { roomId },
          });

          if (bookingCount > 0) {
            throw new ConflictException({
              statusCode: 409,
              code: 'ROOM_HAS_BOOKINGS',
              message: 'Room category cannot be changed because bookings exist',
              error: 'Conflict',
            });
          }

          const category = await tx.roomCategory.findUnique({
            where: { id: dto.categoryId },
          });

          if (!category) {
            throw new NotFoundException('Room category not found');
          }
        }

        const updated = await tx.room.update({
          where: { id: roomId },
          data: {
            ...(dto.number !== undefined ? { number: dto.number } : {}),
            ...(dto.categoryId !== undefined
              ? { categoryId: dto.categoryId }
              : {}),
            ...(dto.floor !== undefined ? { floor: dto.floor } : {}),
          },
          include: { category: true },
        });

        await tx.auditLog.create({
          data: {
            actorId: BigInt(actorId),
            action: 'ROOM_UPDATED',
            entityType: 'ROOM',
            entityId: BigInt(roomId),
            beforeData: {
              number: existing.number,
              categoryId: existing.categoryId,
              floor: existing.floor,
            },
            afterData: {
              number: updated.number,
              categoryId: updated.categoryId,
              floor: updated.floor,
            },
            requestId: randomUUID(),
          },
        });

        return updated;
      });
    } catch (error) {
      this.handleRoomWriteError(error);
    }
  }

  async updateStatus(
    id: string,
    status: RoomStatus,
    statusNote: string | undefined,
    actorId: string,
  ) {
    return this.roomStatusService.transition(
      this.parseId(id),
      status,
      statusNote,
      actorId,
    );
  }

  async delete(id: string, actorId: string) {
    const roomId = this.parseId(id);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.room.findUnique({
        where: { id: roomId },
        include: {
          bookings: {
            select: { id: true },
            take: 1,
          },
        },
      });

      if (!existing) {
        throw new NotFoundException('Room not found');
      }

      if (existing.bookings.length > 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ROOM_HAS_HISTORY',
          message: 'Room cannot be deleted because booking history exists',
          error: 'Conflict',
        });
      }

      await tx.room.delete({
        where: { id: roomId },
      });

      await tx.auditLog.create({
        data: {
          actorId: BigInt(actorId),
          action: 'ROOM_DELETED',
          entityType: 'ROOM',
          entityId: BigInt(roomId),
          beforeData: {
            number: existing.number,
            categoryId: existing.categoryId,
            floor: existing.floor,
            status: existing.status,
          },
          afterData: Prisma.JsonNull,
          requestId: randomUUID(),
        },
      });

      return {
        message: 'Room deleted successfully',
        id: roomId,
      };
    });
  }
  async retire(id: string, actorId: string) {
    const roomId = this.parseId(id);

    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      select: { status: true },
    });

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    if (room.status === 'RETIRED') {
      throw new BadRequestException('Room is already retired');
    }

    return this.roomStatusService.transition(
      roomId,
      'RETIRED',
      undefined,
      actorId,
    );
  }

  private parseId(id: string): number {
    if (!/^[1-9]\d*$/.test(id)) {
      throw new BadRequestException('Invalid room ID');
    }

    const parsed = Number(id);

    if (!Number.isSafeInteger(parsed)) {
      throw new BadRequestException('Invalid room ID');
    }

    return parsed;
  }

  private handleRoomWriteError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ROOM_NUMBER_TAKEN',
        message: 'A room with this number already exists',
        error: 'Conflict',
      });
    }

    throw error;
  }
}
