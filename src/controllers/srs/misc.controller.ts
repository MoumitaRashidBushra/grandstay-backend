import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Public } from '../../auth/decorators/public.decorator.js';
import { RegisterDto } from '../../dto/register.dto.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from '../../services/auth/auth.service.js';

@Controller('auth')
export class RegistrationSkeletonController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  register(@Body() body: RegisterDto) {
    return this.authService.register(body);
  }
}

@Controller()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('health')
  health() {
    return { status: 'ok', endpoint: 'health' };
  }

  @Public()
  @Get('ready')
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      throw new ServiceUnavailableException('Database is unavailable', {
        cause: error,
      });
    }

    return { status: 'ok', endpoint: 'ready' };
  }
}
