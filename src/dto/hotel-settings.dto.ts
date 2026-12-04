import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

// Allows international phone numbers, including Bangladesh country codes.
const PHONE_PATTERN = /^\+?[0-9\s()-]{7,20}$/;

// Validates 24-hour time format (HH:mm), for example 14:00 or 09:30.
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

// Removes leading and trailing whitespace from string values.
function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

// Trims whitespace and converts email addresses to lowercase.
function normalizeEmail({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

// Validates the complete hotel settings payload submitted by an Admin.
export class UpdateSettingsDto {
  // Hotel name is required and must not exceed 120 characters.
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  // Hotel address is required and must not exceed 255 characters.
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  address!: string;

  // Hotel contact number supports international phone number formats.
  @Transform(trimString)
  @IsString()
  @Matches(PHONE_PATTERN, {
    message: 'phone must be a valid contact number',
  })
  @MaxLength(20)
  phone!: string;

  // Validates and normalizes the hotel's contact email address.
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  // Check-in time must use the 24-hour HH:mm format.
  @Matches(TIME_PATTERN, {
    message: 'checkinTime must use HH:mm format',
  })
  checkinTime!: string;

  // Check-out time must use the 24-hour HH:mm format.
  @Matches(TIME_PATTERN, {
    message: 'checkoutTime must use HH:mm format',
  })
  checkoutTime!: string;

  // Stores the hotel's IANA timezone, for example Asia/Dhaka.
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  timezone!: string;
}
