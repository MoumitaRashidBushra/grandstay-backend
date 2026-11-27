const DEFAULT_EXPIRES_IN_SECONDS = 15 * 60;

export function parseJwtExpiresIn(value: string | undefined): number {
  if (value === undefined) {
    return DEFAULT_EXPIRES_IN_SECONDS;
  }

  const match = /^([1-9]\d*)(s|m|h|d)$/i.exec(value.trim());
  if (!match) {
    throw new Error(
      'JWT_EXPIRES_IN must be a positive duration such as 15m, 1h, or 1d',
    );
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier =
    unit === 's'
      ? 1
      : unit === 'm'
        ? 60
        : unit === 'h'
          ? 60 * 60
          : 24 * 60 * 60;
  const seconds = amount * multiplier;

  if (!Number.isSafeInteger(seconds)) {
    throw new Error('JWT_EXPIRES_IN is too large');
  }

  return seconds;
}
