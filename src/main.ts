import { NestFactory } from '@nestjs/core';
import { AppModule, ObserveInstrument } from './app.module.js';
import { configureApp } from './configure-app.js';
import { allowedBrowserOrigin } from './cors-origin.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    instrument: ObserveInstrument,
  });

  app.enableShutdownHooks();

  configureApp(app);

  app.enableCors({
    origin: allowedBrowserOrigin(),
    credentials: true,
    exposedHeaders: ['Retry-After'],
  });

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
