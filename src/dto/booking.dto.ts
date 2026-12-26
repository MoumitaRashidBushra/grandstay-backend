import { Transform, Type } from 'class-transformer';
import {
  IsDefined,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class LeadGuestDto {
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^01[3-9]\d{8}$/)
  mobile!: string;
}

export class BookingDetailsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId!: number;

  @Transform(trimString)
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkIn!: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  checkOut!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  guests!: number;

  @IsDefined()
  @ValidateNested()
  @Type(() => LeadGuestDto)
  leadGuest!: LeadGuestDto;
}

export class BookingQuoteDto extends BookingDetailsDto {}

export class SimulatedPaymentDto {
  @Transform(trimString)
  @IsString()
  @Matches(/^\d{4}(?: ?\d{4}){3}$/)
  cardNumber!: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^(0[1-9]|1[0-2])\/\d{2}$/)
  expiry!: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^\d{3,4}$/)
  cvc!: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^\d{1,10}(?:\.\d{1,2})?$/)
  expectedTotal!: string;
}

export class CreateBookingDto extends BookingDetailsDto {
  @IsDefined()
  @IsNotEmpty()
  @ValidateNested()
  @Type(() => SimulatedPaymentDto)
  payment!: SimulatedPaymentDto;
}
