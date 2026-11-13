import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import * as dotenv from 'dotenv';
import { AppModule } from './app.module';

dotenv.config();

async function bootstrap() {
  const logger = new Logger('NotivotombeBackend');
  const app = await NestFactory.create(AppModule);

  // Parser de cookies HttpOnly
  app.use(cookieParser());

  // Compatibilidade com proxies reversos com ou sem remoção de prefixo (/api)
  app.use((req: any, _res: any, next: any) => {
    if (
      !req.url.startsWith('/api') &&
      !req.url.startsWith('/socket.io')
    ) {
      req.url = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
    }
    next();
  });

  // Habilita graceful shutdown hooks
  app.enableShutdownHooks();

  // Configuração defensiva de CORS
  app.enableCors({
    origin: process.env.CORS_ORIGIN || '*',
    credentials: true,
  });

  // Prefixo global unificado para todas as rotas REST
  app.setGlobalPrefix('api');

  const port = Number(process.env.PORT) || 3001;
  await app.listen(port, '0.0.0.0');
  logger.log(`Serviço Notivotombe NestJS operando em http://0.0.0.0:${port}/api`);
}

bootstrap();
