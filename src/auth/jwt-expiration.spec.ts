import { describe, expect, it } from 'vitest';

import { parseJwtExpiresIn } from './jwt-expiration.js';

describe('parseJwtExpiresIn', () => {
  it('defaults to 15 minutes when no value is configured', () => {
    expect(parseJwtExpiresIn(undefined)).toBe(900);
  });

  it.each([
    ['30s', 30],
    ['15m', 900],
    ['1h', 3600],
    ['1d', 86_400],
  ])('parses %s as seconds', (value, seconds) => {
    expect(parseJwtExpiresIn(value)).toBe(seconds);
  });

  it.each(['0m', '1w', 'invalid', '999999999999999999999d'])(
    'rejects invalid duration %s',
    (value) => {
      expect(() => parseJwtExpiresIn(value)).toThrow('JWT_EXPIRES_IN');
    },
  );
});
