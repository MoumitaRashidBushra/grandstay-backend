import {
  Body,
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';

import { AllowDuringPasswordReset } from '../../auth/decorators/allow-during-password-reset.decorator.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../../auth/guards/jwt-auth.guard.js';
import { ChangePasswordDto } from '../../dto/change-password.dto.js';
import { UpdateMyProfileDto } from '../../dto/update-my-profile.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { getUserUniqueViolationField } from '../../prisma/unique-user-violation.js';
import { AuthService } from '../../services/auth/auth.service.js';
/*AuthenticatedRequest is only used as a TypeScript type.
import type tells TypeScript that it doesn't need to import this as a runtime JavaScript value.
This satisfies the isolatedModules and emitDecoratorMetadata requirements.*/

@Controller('me')
export class MeController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @AllowDuringPasswordReset()
  @Roles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.CUSTOMER)
  async getProfile(@Req() request: AuthenticatedRequest) {
    const userId = BigInt(request.user.sub);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        mobile: true,
        role: true,
        mustResetPw: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return {
      ...user,
      id: user.id.toString(),
    };
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  @Roles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.CUSTOMER)
  async updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() body: UpdateMyProfileDto,
  ) {
    if (body.fullName === undefined && body.mobile === undefined) {
      throw new BadRequestException('No changes were provided');
    }

    if (body.mobile !== undefined) {
      const existingMobile = await this.prisma.user.findFirst({
        where: {
          mobile: body.mobile,
          id: { not: BigInt(request.user.sub) },
        },
        select: { id: true },
      });
      if (existingMobile) {
        throw new ConflictException({
          statusCode: 409,
          code: 'MOBILE_TAKEN',
          message: 'Mobile number is already registered',
        });
      }
    }

    try {
      const user = await this.prisma.user.update({
        where: { id: BigInt(request.user.sub) },
        data: {
          ...(body.fullName !== undefined
            ? { fullName: body.fullName }
            : {}),
          ...(body.mobile !== undefined ? { mobile: body.mobile } : {}),
        },
        select: {
          id: true,
          fullName: true,
          email: true,
          mobile: true,
          role: true,
          mustResetPw: true,
        },
      });

      return {
        ...user,
        id: user.id.toString(),
      };
    } catch (error) {
      if (getUserUniqueViolationField(error) !== null) {
        throw new ConflictException({
          statusCode: 409,
          code: 'MOBILE_TAKEN',
          message: 'Mobile number is already registered',
        });
      }

      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2025'
      ) {
        throw new NotFoundException('User not found');
      }

      throw error;
    }
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  @AllowDuringPasswordReset()
  @Roles(UserRole.ADMIN, UserRole.RECEPTIONIST, UserRole.CUSTOMER)
  changePassword(
    @Req() request: AuthenticatedRequest,
    @Body() body: ChangePasswordDto,
  ) {
    return this.authService.changePassword(request.user.sub, body);
  }
}
