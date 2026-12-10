import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from '@jest/globals';

import { UpdateMyProfileDto } from './update-my-profile.dto.js';

describe('UpdateMyProfileDto', () => {
  async function getErrors(value: Record<string, unknown>) {
    return validate(plainToInstance(UpdateMyProfileDto, value));
  }

  it('trims and validates fullName between 3 and 120 characters', async () => {
    const valid = plainToInstance(UpdateMyProfileDto, {
      fullName: '  Jane Doe  ',
    });

    expect(valid.fullName).toBe('Jane Doe');
    await expect(getErrors({ fullName: 'ab' })).resolves.not.toHaveLength(0);
    await expect(
      getErrors({ fullName: 'A'.repeat(121) }),
    ).resolves.not.toHaveLength(0);
    await expect(
      getErrors({ fullName: 'A'.repeat(120) }),
    ).resolves.toHaveLength(0);
  });

  it('accepts a Bangladesh mobile number and rejects other formats', async () => {
    await expect(
      getErrors({ mobile: '01712345678' }),
    ).resolves.toHaveLength(0);
    await expect(
      getErrors({ mobile: '01212345678' }),
    ).resolves.not.toHaveLength(0);
  });

  it('does not accept null as an update value', async () => {
    await expect(getErrors({ fullName: null })).resolves.not.toHaveLength(0);
    await expect(getErrors({ mobile: null })).resolves.not.toHaveLength(0);
  });
});
