import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { Public } from '../../auth/decorators/public.decorator.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../../auth/guards/jwt-auth.guard.js';
import {
  CreateRoomCategoryDto,
  UpdateRoomCategoryDto,
} from '../../dto/room-category.dto.js';
import { UpdateSettingsDto } from '../../dto/hotel-settings.dto.js';
import { AvailabilityService } from '../../services/rooms/availability.service.js';
import { RoomCategoryService } from '../../services/rooms/room-category.service.js';
import { SettingsService } from '../../services/settings/settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Public()
  @Get()
  getSettings() {
    return this.settingsService.getSettings();
  }

  @Put()
  @Roles(UserRole.ADMIN)
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.settingsService.updateSettings(dto);
  }
}

@Controller('categories')
export class CategoriesController {
  constructor(private readonly roomCategoryService: RoomCategoryService) {}

  @Public()
  @Get()
  getCategories() {
    return this.roomCategoryService.list();
  }

  @Public()
  @Get(':id')
  getCategory(@Param('id') id: string) {
    return this.roomCategoryService.getById(id);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  createCategory(
    @Body() dto: CreateRoomCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomCategoryService.create(dto, request.user.sub);
  }

  @Patch()
  @Roles(UserRole.ADMIN)
  updateCategory(
    @Body() dto: UpdateRoomCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomCategoryService.update(dto, request.user.sub);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  deleteCategory(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.roomCategoryService.delete(id, request.user.sub);
  }
}

@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Public()
  @Get()
  getAvailability(
    @Query()
    query: {
      checkIn?: string;
      checkOut?: string;
      guests?: string;
    },
  ) {
    return this.availabilityService.search(query);
  }
}
