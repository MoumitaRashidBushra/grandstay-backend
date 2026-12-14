import { jest } from '@jest/globals';

import { AvailabilityService } from '../../services/rooms/availability.service.js';
import { RoomCategoryService } from '../../services/rooms/room-category.service.js';
import { SettingsService } from '../../services/settings/settings.service.js';

import {
  AvailabilityController,
  CategoriesController,
  SettingsController,
} from './public-catalog.controller.js';

describe('SettingsController', () => {
  const settings = {
    id: 1,
    name: 'GrandStay Hotel',
    address: 'Dhaka, Bangladesh',
    phone: '+8801700000000',
    email: 'contact@grandstay.example',
    checkinTime: '14:00',
    checkoutTime: '12:00',
    timezone: 'Asia/Dhaka',
  };

  let settingsService: {
    getSettings: ReturnType<typeof jest.fn>;
    updateSettings: ReturnType<typeof jest.fn>;
  };

  let controller: SettingsController;

  beforeEach(() => {
    jest.clearAllMocks();

    settingsService = {
      getSettings: jest.fn(),
      updateSettings: jest.fn(),
    };

    controller = new SettingsController(
      settingsService as unknown as SettingsService,
    );
  });

  it('returns the current hotel settings', async () => {
    settingsService.getSettings.mockResolvedValue(settings);

    await expect(controller.getSettings()).resolves.toEqual(settings);

    expect(settingsService.getSettings).toHaveBeenCalledTimes(1);
  });

  it('updates hotel settings through the service', async () => {
    const dto = {
      name: 'GrandStay Premium Hotel',
      address: 'Dhaka, Bangladesh',
      phone: '+8801700000000',
      email: 'contact@grandstay.example',
      checkinTime: '15:00',
      checkoutTime: '11:00',
      timezone: 'Asia/Dhaka',
    };

    const updatedSettings = {
      ...settings,
      ...dto,
    };

    settingsService.updateSettings.mockResolvedValue(updatedSettings);

    await expect(controller.updateSettings(dto)).resolves.toEqual(
      updatedSettings,
    );

    expect(settingsService.updateSettings).toHaveBeenCalledWith(dto);
  });
});

describe('CategoriesController', () => {
  let categoryService: {
    list: ReturnType<typeof jest.fn>;
    getById: ReturnType<typeof jest.fn>;
    create: ReturnType<typeof jest.fn>;
    update: ReturnType<typeof jest.fn>;
    delete: ReturnType<typeof jest.fn>;
  };

  let controller: CategoriesController;

  beforeEach(() => {
    jest.clearAllMocks();

    categoryService = {
      list: jest.fn(),
      getById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    controller = new CategoriesController(
      categoryService as unknown as RoomCategoryService,
    );
  });

  it('returns categories from the service', async () => {
    const categories = [
      { id: 1, name: 'Standard', capacity: 2 },
      { id: 2, name: 'Deluxe', capacity: 3 },
      { id: 3, name: 'Suite', capacity: 4 },
    ];

    categoryService.list.mockResolvedValue(categories);

    await expect(controller.getCategories()).resolves.toEqual(categories);

    expect(categoryService.list).toHaveBeenCalledTimes(1);
  });

  it('returns a category by ID through the service', async () => {
    const category = { id: 1, name: 'Standard', capacity: 2 };

    categoryService.getById.mockResolvedValue(category);

    await expect(controller.getCategory('1')).resolves.toEqual(category);

    expect(categoryService.getById).toHaveBeenCalledWith('1');
  });

  it('creates a category through the service', async () => {
    const dto = {
      name: 'Family',
      nightlyPrice: 5500,
      capacity: 4,
    };
    const request = {
      user: { sub: '1' },
    };
    const created = { id: 4, name: 'Family', nightlyPrice: 5500, capacity: 4 };

    categoryService.create.mockResolvedValue(created);

    await expect(
      controller.createCategory(dto, request as never),
    ).resolves.toEqual(created);

    expect(categoryService.create).toHaveBeenCalledWith(dto, '1');
  });

  it('updates a category through the service', async () => {
    const dto = {
      categoryId: 1,
      nightlyPrice: 3000,
    };
    const request = {
      user: { sub: '1' },
    };

    const updatedCategory = {
      id: 1,
      name: 'Standard',
      nightlyPrice: 3000,
    };

    categoryService.update.mockResolvedValue(updatedCategory);

    await expect(
      controller.updateCategory(dto, request as never),
    ).resolves.toEqual(updatedCategory);

    expect(categoryService.update).toHaveBeenCalledWith(dto, '1');
  });

  it('deletes a category through the service', async () => {
    const request = { user: { sub: '1' } };
    const result = {
      message: 'Room category deleted successfully',
      id: 4,
    };

    categoryService.delete.mockResolvedValue(result);

    await expect(
      controller.deleteCategory('4', request as never),
    ).resolves.toEqual(result);

    expect(categoryService.delete).toHaveBeenCalledWith('4', '1');
  });
});

describe('AvailabilityController', () => {
  it('returns the categories that are free for the stay', async () => {
    const availabilityService = {
      search: jest.fn().mockResolvedValue({
        checkIn: '2026-11-10',
        checkOut: '2026-11-13',
        guests: 2,
        nights: 3,
        categories: [],
      }),
    };
    const controller = new AvailabilityController(
      availabilityService as unknown as AvailabilityService,
    );
    const query = {
      checkIn: '2026-11-10',
      checkOut: '2026-11-13',
      guests: '2',
    };

    await expect(controller.getAvailability(query)).resolves.toMatchObject({
      nights: 3,
      categories: [],
    });
    expect(availabilityService.search).toHaveBeenCalledWith(query);
  });
});
