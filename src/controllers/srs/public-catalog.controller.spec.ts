import { jest } from '@jest/globals';
import { NotImplementedException } from '@nestjs/common';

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

  // Verifies that the controller returns settings from the service.
  it('returns the current hotel settings', async () => {
    settingsService.getSettings.mockResolvedValue(settings);

    await expect(controller.getSettings()).resolves.toEqual(settings);

    expect(settingsService.getSettings).toHaveBeenCalledTimes(1);
  });

  // Verifies that the controller forwards update data to the service.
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
  const controller = new CategoriesController();

  it('getCategories returns the public skeleton response', () => {
    expect(controller.getCategories()).toMatchObject({ access: 'public' });
  });

  it('getCategory returns the public skeleton response', () => {
    expect(controller.getCategory('1')).toMatchObject({ access: 'public' });
  });

  it('updateCategory is not implemented yet', () => {
    expect(() => controller.updateCategory({})).toThrow(
      NotImplementedException,
    );
  });
});

describe('AvailabilityController', () => {
  it('echoes the search query back', () => {
    const query = {
      checkIn: '2026-01-01',
      checkOut: '2026-01-03',
      guests: '2',
    };

    expect(new AvailabilityController().getAvailability(query)).toMatchObject({
      access: 'public',
      query,
    });
  });
});
