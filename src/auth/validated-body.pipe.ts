import {
  BadRequestException,
  UnprocessableEntityException,
  type PipeTransform,
  type ValidationError,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

export function isEmptyBody(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

export function validationException(
  errors: ValidationError[],
): BadRequestException | UnprocessableEntityException {
  const nightlyPriceError = errors.find(
    (error) =>
      error.property === 'nightlyPrice' && error.constraints?.min !== undefined,
  );

  if (nightlyPriceError) {
    return new UnprocessableEntityException({
      statusCode: 422,
      code: 'VALIDATION_FAILED',
      message: ['nightlyPrice must be greater than 0'],
      error: 'Unprocessable Entity',
    });
  }

  return new BadRequestException({
    statusCode: 400,
    code: 'VALIDATION_FAILED',
    message: flattenValidationErrors(errors),
    error: 'Bad Request',
  });
}

export function validatedBody<T extends object>(metatype: new () => T) {
  return new ValidatedBodyPipe(metatype);
}

class ValidatedBodyPipe<T extends object> implements PipeTransform<
  unknown,
  Promise<T>
> {
  constructor(private readonly metatype: new () => T) {}

  async transform(value: unknown): Promise<T> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_FAILED',
        message: ['Request body must be a JSON object'],
        error: 'Bad Request',
      });
    }

    const object = plainToInstance(this.metatype, value);
    const errors = await validate(object, { whitelist: true });

    if (errors.length > 0) {
      throw validationException(errors);
    }

    return object;
  }
}

function flattenValidationErrors(errors: ValidationError[]): string[] {
  const messages: string[] = [];

  for (const error of errors) {
    if (error.constraints) {
      messages.push(...Object.values(error.constraints));
    }

    if (error.children?.length) {
      messages.push(...flattenValidationErrors(error.children));
    }
  }

  return messages;
}
