import { allowedOrigins, validateProductionEnvironment } from './common/config/environment';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module';

async function bootstrap() {
  validateProductionEnvironment();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.setGlobalPrefix('api/v1');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());

  const proxyHops = process.env.TRUST_PROXY_HOPS;
  if (proxyHops && /^[1-9]\d*$/.test(proxyHops)) app.set('trust proxy', Number(proxyHops));
  const origins = allowedOrigins();
  app.enableCors({ origin: origins, credentials: true });
  app.use('/api/v1', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    const origin = req.get('origin');
    if (origin && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !origins.includes(origin)) {
      return res.status(403).json({
        statusCode: 403,
        code: 'ORIGIN_NOT_ALLOWED',
        message: 'Request origin is not allowed',
        timestamp: new Date().toISOString(),
        path: req.originalUrl.split('?')[0],
      });
    }
    next();
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('TeamForge API')
      .setDescription('Multi-tenant project management and team collaboration API.')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, swaggerConfig));
  }

  app.enableShutdownHooks();

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`TeamForge API listening on port ${port}`);
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'TeamForge API failed to start');
  process.exit(1);
});
