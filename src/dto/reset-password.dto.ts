import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

import { PASSWORD_PATTERN } from './password-policy.js';

export class ResetPasswordDto {
  @IsString()
  @MinLength(8)
  @MaxLength(64)
  @Matches(PASSWORD_PATTERN, {
    message: 'password must contain at least one letter and one digit',
  })
  password!: string;
}
