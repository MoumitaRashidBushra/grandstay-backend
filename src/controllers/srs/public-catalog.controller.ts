import {
  Body,
  Controller,
  Get,
  NotImplementedException,
  Param,
  Patch,
  Put,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { Public } from '../../auth/decorators/public.decorator.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { UpdateSettingsDto } from '../../dto/hotel-settings.dto.js';
import { SettingsService } from '../../services/settings/settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  // Allows public access to the current hotel settings.
  @Public()
  @Get()
  getSettings() {
    return this.settingsService.getSettings();
  }

  // Only Admin users can update hotel settings.
  @Put()
  @Roles(UserRole.ADMIN)
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.settingsService.updateSettings(dto);
  }
}

@Controller('categories')
export class CategoriesController {
  @Public()
  @Get()
  getCategories() {
    return {
      message: 'Categories list endpoint skeleton',
      access: 'public',
    };
  }

  @Public()
  @Get(':id')
  getCategory(@Param('id') _id: string) {
    return {
      message: 'Category detail endpoint skeleton',
      access: 'public',
    };
  }

  @Patch()
  @Roles(UserRole.ADMIN)
  updateCategory(@Body() _body: unknown): never {
    throw new NotImplementedException('Category update is not implemented yet');
  }
}

@Controller('availability')
export class AvailabilityController {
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
    return {
      message: 'Availability search endpoint skeleton',
      access: 'public',
      query,
    };
  }
}
