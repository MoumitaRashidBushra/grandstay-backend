import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from '@jest/globals';

import { RegisterDto } from './register.dto.js';
import {
  CreateStaffDto,
  UpdateStaffDto,
} from './staff.dto.js';

const nameDtos = [
  { name: 'customer registration', dto: RegisterDto },
  { name: 'staff creation', dto: CreateStaffDto },
  { name: 'staff update', dto: UpdateStaffDto },
];

describe.each(nameDtos)('$name fullName validation', ({ dto }) => {
  async function getNameErrors(fullName: string) {
    const instance = plainToInstance(dto, { fullName });
    const errors = await validate(instance);
    return errors.find((error) => error.property === 'fullName')?.constraints;
  }

  it('trims names before validating the 3-character minimum', async () => {
    const instance = plainToInstance(dto, { fullName: '  Ada  ' });
    expect(instance.fullName).toBe('Ada');
    await expect(getNameErrors('  ab  ')).resolves.toHaveProperty('minLength');
  });

  it('accepts 120 characters and rejects names longer than 120', async () => {
    await expect(getNameErrors('A'.repeat(120))).resolves.toBeUndefined();
    await expect(getNameErrors('A'.repeat(121))).resolves.toHaveProperty(
      'maxLength',
    );
  });
});
