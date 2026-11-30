import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { ChangePasswordDto } from './change-password.dto.js';
import { RegisterDto } from './register.dto.js';
import { ResetPasswordDto } from './reset-password.dto.js';
import { CreateStaffDto } from './staff.dto.js';

const passwordDtos: Array<{
  name: string;
  dto: new () => object;
  property: string;
}> = [
  { name: 'registration', dto: RegisterDto, property: 'password' },
  { name: 'password change', dto: ChangePasswordDto, property: 'newPassword' },
  { name: 'password reset', dto: ResetPasswordDto, property: 'password' },
  { name: 'staff creation', dto: CreateStaffDto, property: 'password' },
];

describe.each(passwordDtos)('$name password policy', ({ dto, property }) => {
  async function getPasswordErrors(value: string) {
    const instance = plainToInstance(dto, { [property]: value });
    const errors = await validate(instance);
    return errors.find((error) => error.property === property)?.constraints;
  }

  it('accepts a password at the 8-character minimum', async () => {
    await expect(getPasswordErrors('Abcdef1x')).resolves.toBeUndefined();
  });

  it('accepts a 64-character password and rejects longer passwords', async () => {
    const maximumLengthPassword = `A1${'a'.repeat(62)}`;

    await expect(
      getPasswordErrors(maximumLengthPassword),
    ).resolves.toBeUndefined();
    await expect(
      getPasswordErrors(`${maximumLengthPassword}a`),
    ).resolves.toHaveProperty('maxLength');
  });

  it.each(['abcdefgh', '12345678', 'Abc1'])(
    'rejects passwords without a letter, digit, or minimum length: %s',
    async (password) => {
      await expect(getPasswordErrors(password)).resolves.toBeDefined();
    },
  );
});
