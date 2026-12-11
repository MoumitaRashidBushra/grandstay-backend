import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function emptyToUndefined({ value }: { value: unknown }): unknown {
  if (value === null || (typeof value === 'string' && !value.trim())) {
    return undefined;
  }

  return value;
}

function optionalNumber({ value }: { value: unknown }): unknown {
  if (value === null) {
    return undefined;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? Number(trimmed) : undefined;
  }

  return value;
}

function trimFacilities({ value }: { value: unknown }): unknown {
  if (value === null || (typeof value === 'string' && !value.trim())) {
    return undefined;
  }

  return Array.isArray(value)
    ? value.map((facility) =>
        typeof facility === 'string' ? facility.trim() : facility,
      )
    : value;
}

export class UpdateRoomCategoryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId!: number;

  @IsOptional()
  @Transform(optionalNumber)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  nightlyPrice?: number;

  @IsOptional()
  @Transform(optionalNumber)
  @IsInt()
  @Min(1)
  @Max(10)
  capacity?: number;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @Transform(trimFacilities)
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(100, { each: true })
  facilities?: string[];
}

export class CreateRoomCategoryDto {
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  name!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  nightlyPrice!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  capacity!: number;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  facilities?: string[];
}
