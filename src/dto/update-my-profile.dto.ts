import { Transform } from 'class-transformer';
import {
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const MOBILE_PATTERN = /^01[3-9]\d{8}$/;

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UpdateMyProfileDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  fullName?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @Matches(MOBILE_PATTERN, {
    message: 'mobile must be an 11-digit Bangladeshi mobile number',
  })
  mobile?: string;
}
