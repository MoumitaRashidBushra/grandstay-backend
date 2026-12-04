import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { SrsEndpointsModule } from './endpoints/endpoints.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { UsersModule } from './users/users.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ObserveModule.forRoot({
      enabled: false,
      serviceId: 'grandstay-backend',
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    SrsEndpointsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
