export type UserUniqueField = 'email' | 'mobile' | 'unknown';

export function getUserUniqueViolationField(
  error: unknown,
): UserUniqueField | null {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    error.code !== 'P2002'
  ) {
    return null;
  }

  const meta = 'meta' in error ? error.meta : undefined;
  if (typeof meta !== 'object' || meta === null || !('target' in meta)) {
    return 'unknown';
  }

  const target = meta.target;
  const fields =
    typeof target === 'string'
      ? [target]
      : Array.isArray(target)
        ? target.filter((field): field is string => typeof field === 'string')
        : [];
  const normalizedTarget = fields.join(' ').toLowerCase();

  if (normalizedTarget.includes('mobile')) {
    return 'mobile';
  }
  if (normalizedTarget.includes('email')) {
    return 'email';
  }

  return 'unknown';
}
