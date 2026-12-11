import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';

import {
  CreateRoomCategoryDto,
  UpdateRoomCategoryDto,
} from '../../dto/room-category.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class RoomCategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    return this.prisma.roomCategory.findMany({
      orderBy: { id: 'asc' },
      select: {
        id: true,
        name: true,
        nightlyPrice: true,
        capacity: true,
        description: true,
        facilities: true,
        updatedAt: true,
      },
    });
  }

  async getById(id: string) {
    const categoryId = this.parseId(id);

    const category = await this.prisma.roomCategory.findUnique({
      where: { id: categoryId },
      select: {
        id: true,
        name: true,
        nightlyPrice: true,
        capacity: true,
        description: true,
        facilities: true,
        updatedAt: true,
      },
    });

    if (!category) {
      throw new NotFoundException('Room category not found');
    }

    return category;
  }

  async create(dto: CreateRoomCategoryDto, actorId: string) {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const duplicate = await tx.roomCategory.findFirst({
          where: {
            name: { equals: dto.name, mode: 'insensitive' },
          },
          select: { id: true },
        });

        if (duplicate) {
          throw new ConflictException(
            'A category with this name already exists',
          );
        }

        const category = await tx.roomCategory.create({
          data: {
            name: dto.name,
            nightlyPrice: dto.nightlyPrice,
            capacity: dto.capacity,
            description: dto.description ?? '',
            facilities:
              dto.facilities === undefined
                ? []
                : this.cleanFacilities(dto.facilities),
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: BigInt(actorId),
            action: 'CATEGORY_CREATED',
            entityType: 'ROOM_CATEGORY',
            entityId: BigInt(category.id),
            beforeData: Prisma.JsonNull,
            afterData: {
              name: category.name,
              nightlyPrice: category.nightlyPrice.toString(),
              capacity: category.capacity,
              description: category.description,
              facilities: category.facilities,
            },
            requestId: randomUUID(),
          },
        });

        return category;
      });

      return {
        id: created.id,
        name: created.name,
        nightlyPrice: created.nightlyPrice,
        capacity: created.capacity,
        description: created.description,
        facilities: created.facilities,
        updatedAt: created.updatedAt,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A category with this name already exists');
      }

      throw error;
    }
  }

  async update(dto: UpdateRoomCategoryDto, actorId: string) {
    // Each booking keeps the nightly price copied onto it at confirmation.
    // Changing the category price applies to new bookings only.
    const { categoryId, ...changes } = dto;

    if (changes.facilities !== undefined) {
      changes.facilities = this.cleanFacilities(changes.facilities);
    }

    const hasChanges = Object.values(changes).some(
      (value) => value !== undefined,
    );

    if (!hasChanges) {
      throw new BadRequestException(
        'At least one category field must be provided',
      );
    }

    const existing = await this.prisma.roomCategory.findUnique({
      where: { id: categoryId },
    });

    if (!existing) {
      throw new NotFoundException('Room category not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const category = await tx.roomCategory.update({
        where: { id: categoryId },
        data: changes,
      });

      await tx.auditLog.create({
        data: {
          actorId: BigInt(actorId),
          action: 'CATEGORY_UPDATED',
          entityType: 'ROOM_CATEGORY',
          entityId: BigInt(categoryId),
          beforeData: {
            nightlyPrice: existing.nightlyPrice.toString(),
            capacity: existing.capacity,
            description: existing.description,
            facilities: existing.facilities,
          },
          afterData: {
            nightlyPrice: category.nightlyPrice.toString(),
            capacity: category.capacity,
            description: category.description,
            facilities: category.facilities,
          },
          requestId: randomUUID(),
        },
      });

      return category;
    });

    return {
      id: updated.id,
      name: updated.name,
      nightlyPrice: updated.nightlyPrice,
      capacity: updated.capacity,
      description: updated.description,
      facilities: updated.facilities,
      updatedAt: updated.updatedAt,
    };
  }

  async delete(id: string, actorId: string) {
    const categoryId = this.parseId(id);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.roomCategory.findUnique({
          where: { id: categoryId },
        });

        if (!existing) {
          throw new NotFoundException('Room category not found');
        }

        const roomCount = await tx.room.count({
          where: { categoryId },
        });

        if (roomCount > 0) {
          throw new ConflictException(
            'Room category cannot be deleted because rooms are assigned',
          );
        }

        await tx.roomCategory.delete({
          where: { id: categoryId },
        });

        await tx.auditLog.create({
          data: {
            actorId: BigInt(actorId),
            action: 'CATEGORY_DELETED',
            entityType: 'ROOM_CATEGORY',
            entityId: BigInt(categoryId),
            beforeData: {
              name: existing.name,
              nightlyPrice: existing.nightlyPrice.toString(),
              capacity: existing.capacity,
              description: existing.description,
              facilities: existing.facilities,
            },
            afterData: Prisma.JsonNull,
            requestId: randomUUID(),
          },
        });

        return {
          message: 'Room category deleted successfully',
          id: categoryId,
        };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'Room category cannot be deleted because rooms are assigned',
        );
      }

      throw error;
    }
  }

  private cleanFacilities(facilities: string[]): string[] {
    return facilities
      .map((facility) => facility.trim())
      .filter((facility) => facility.length > 0);
  }

  private parseId(id: string): number {
    if (!/^[1-9]\d*$/.test(id)) {
      throw new BadRequestException('Invalid category ID');
    }

    const parsed = Number(id);

    if (!Number.isSafeInteger(parsed) || parsed > 32767) {
      throw new BadRequestException('Invalid category ID');
    }

    return parsed;
  }
}
