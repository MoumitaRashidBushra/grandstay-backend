import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { UpdateRoomCategoryDto } from '../../dto/room-category.dto.js';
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

  async update(dto: UpdateRoomCategoryDto, actorId: string) {
    const { categoryId, ...changes } = dto;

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
