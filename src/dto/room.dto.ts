import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { RoomStatus } from '@prisma/client';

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

export class CreateRoomDto {
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  number!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(32767)
  floor!: number;
}

export class UpdateRoomDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MinLength(1)
  @MaxLength(10)
  number?: string;

  @IsOptional()
  @Transform(optionalNumber)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @IsOptional()
  @Transform(optionalNumber)
  @IsInt()
  @Min(0)
  @Max(32767)
  floor?: number;
}

export class UpdateRoomStatusDto {
  @IsEnum(RoomStatus)
  status!: RoomStatus;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  statusNote?: string;
}

export class ListRoomsQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(10)
  number?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  categoryId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  floor?: number;

  @IsOptional()
  @IsEnum(RoomStatus)
  status?: RoomStatus;
}
