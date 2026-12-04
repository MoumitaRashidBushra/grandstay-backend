import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

import { PASSWORD_PATTERN } from './password-policy.js';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(64)
  @Matches(PASSWORD_PATTERN, {
    message: 'newPassword must contain at least one letter and one digit',
  })
  newPassword!: string;
}
