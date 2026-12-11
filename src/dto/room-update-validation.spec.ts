import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from '@jest/globals';

import { UpdateRoomCategoryDto } from './room-category.dto.js';
import { UpdateRoomDto } from './room.dto.js';

describe('room update DTO validation', () => {
  it('treats blank category fields as omitted and trims facilities', async () => {
    const dto = plainToInstance(UpdateRoomCategoryDto, {
      categoryId: 1,
      nightlyPrice: ' ',
      capacity: '',
      description: '   ',
      facilities: [' Wi-Fi ', ' TV '],
    });

    expect(dto.nightlyPrice).toBeUndefined();
    expect(dto.capacity).toBeUndefined();
    expect(dto.description).toBeUndefined();
    expect(dto.facilities).toEqual(['Wi-Fi', 'TV']);
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects blank facility entries but allows an empty list to clear facilities', async () => {
    const invalidDto = plainToInstance(UpdateRoomCategoryDto, {
      categoryId: 1,
      facilities: ['  '],
    });

    expect(await validate(invalidDto)).not.toHaveLength(0);

    const clearDto = plainToInstance(UpdateRoomCategoryDto, {
      categoryId: 1,
      facilities: [],
    });

    await expect(validate(clearDto)).resolves.toHaveLength(0);

    const omittedDto = plainToInstance(UpdateRoomCategoryDto, {
      categoryId: 1,
      facilities: null,
    });

    expect(omittedDto.facilities).toBeUndefined();
    await expect(validate(omittedDto)).resolves.toHaveLength(0);
  });

  it('treats blank room fields as omitted and converts nonblank numeric strings', async () => {
    const dto = plainToInstance(UpdateRoomDto, {
      number: '  ',
      categoryId: '',
      floor: '  ',
    });

    expect(dto.number).toBeUndefined();
    expect(dto.categoryId).toBeUndefined();
    expect(dto.floor).toBeUndefined();
    await expect(validate(dto)).resolves.toHaveLength(0);

    const numericDto = plainToInstance(UpdateRoomDto, { floor: '2' });
    expect(numericDto.floor).toBe(2);
    await expect(validate(numericDto)).resolves.toHaveLength(0);
  });
});
