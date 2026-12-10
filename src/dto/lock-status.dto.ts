// DTO means Data Transfer Object. It defines the structure and validation rules for incoming lock-status requests.

import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class LockStatusDto {
  // Trim whitespace before validating the email address.
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsEmail()
  @IsString()
  @IsNotEmpty()
  email!: string;
}
