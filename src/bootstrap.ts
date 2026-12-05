import {
  GatewayTimeoutException,
  Type,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from '@fastify/helmet';
import { Logger } from 'nestjs-pino';
import { timeout, throwError } from 'rxjs';
import { AppModule } from './app.module';
import { Environment } from './config/environment';
import { requestId } from './infrastructure/observability/logger';
import { HttpErrorFilter } from './common/http-error.filter';

export async function createApp(env: Environment, imports: Type[] = []) {
  const adapter = new FastifyAdapter({
    bodyLimit: env.BODY_LIMIT_BYTES,
    requestTimeout: env.REQUEST_TIMEOUT_MS,
    trustProxy: env.TRUSTED_PROXIES.length ? env.TRUSTED_PROXIES : false,
    requestIdHeader: false,
    genReqId: requestId,
  });
  adapter.getInstance().addHook('onRequest', async (req, reply) => {
    reply.header('x-request-id', req.id);
  });
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.configure(env, imports),
    adapter,
    { bufferLogs: true },
  );
  app.useLogger(app.get(Logger));
  await app.register(helmet);
  app.enableCors({ origin: env.CORS_ORIGINS });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter());
  app.useGlobalInterceptors({
    intercept: (_, next) =>
      next
        .handle()
        .pipe(
          timeout({
            first: env.HANDLER_TIMEOUT_MS,
            with: () => throwError(() => new GatewayTimeoutException()),
          }),
        ),
  });
  if (env.NODE_ENV !== 'production') {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('URL Shortener API')
        .setVersion('1')
        .build(),
    );
    SwaggerModule.setup('docs', app, document);
  }
  app.enableShutdownHooks();
  return app;
}
