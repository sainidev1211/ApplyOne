import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger, VersioningType } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import compression from 'compression';
import type { Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module.js';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor.js';
import { isServerlessRuntime, serverlessConfigurationIssues } from './config/serverless-runtime.js';


async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const serverless = isServerlessRuntime();
  const issues = serverlessConfigurationIssues();
  if (issues.length) {
    // Configuration diagnostics contain variable names, never values.
    logger.error(`Serverless configuration missing or invalid: ${issues.join(', ')}`);
    throw new Error('Invalid serverless configuration');
  }

  const app = await NestFactory.create(AppModule, { rawBody: true });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port', 3000);
  const nodeEnv = serverless ? 'production' : configService.get<string>('app.nodeEnv', 'development');

  // Private uploads are never served by a broad static-file mount. Authenticated resume routes enforce owner/admin scope.

  // ── Security ────────────────────────────────────────────────
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(compression());

  // ── CORS ────────────────────────────────────────────────────
  const corsOrigin = configService.get<string>('FRONTEND_URL');
  if (!corsOrigin && nodeEnv === 'production') {
    logger.warn(
      'FRONTEND_URL is not defined. CORS will only allow the hardcoded production URLs. ' +
        'For production, set FRONTEND_URL environment variable.',
    );
  }

  const corsOrigins =
    process.env.LOCAL_ONLY === 'true' ? (corsOrigin || 'http://localhost:3000,http://localhost:3001').split(',').map(url=>url.trim()) : nodeEnv === 'production'
      ? corsOrigin
        ? corsOrigin.split(',').map((url) => url.trim())
        : ['https://applyone.co', 'https://www.applyone.co', 'https://applyone.co.in', 'https://www.applyone.co.in']
      : [
          ...(corsOrigin ? corsOrigin.split(',').map(url=>url.trim()) : ['http://localhost:5173']),
          'http://localhost:5174',
          'http://localhost:3001',
          'http://127.0.0.1:5173',
          'http://127.0.0.1:5174',
        ];

  // JWT is provided through Authorization, not cookies. Reject browser-origin writes
  // from untrusted origins (including non-CORS form posts) and local DNS rebinding.
  app.use((req:Request,res:Response,next:NextFunction)=>{
    if(process.env.LOCAL_ONLY==='true' && ![`localhost:${port}`,`127.0.0.1:${port}`].includes(req.headers.host || '')) return res.status(400).json({message:'Invalid local host'});
    const origin=req.get('Origin');
    if(origin && !corsOrigins.includes(origin)) return res.status(403).json({message:'Origin not allowed'});
    next();
  });
  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Correlation-ID'],
    credentials: false,
  });

  // ── Global prefix (exclude health routes for simplicity) ────
  app.setGlobalPrefix('api/v1', {
    exclude: ['health','health/ready'],
  });

  // ── Global Validation Pipe ──────────────────────────────────
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // ── Global Filters & Interceptors ───────────────────────────
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new ResponseInterceptor(),
  );

  // ── Swagger (non-production only) ───────────────────────────
  if (nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('ApplyOne API')
      .setDescription(
        'ApplyOne career workspace API. Sign in with a configured account to authorize requests.',
      )
      .setVersion('1.0.0')
      .addBearerAuth(
        {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Paste your JWT access token here',
        },
        'JWT',
      )
      .addTag('Auth', 'DEV_ONLY — Temporary development authentication')
      .addTag('Health', 'Server health and status checks')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'list',
        filter: true,
        showRequestDuration: true,
      },
    });

    logger.log(`📖 Swagger: http://localhost:${port}/api/docs`);
  }

  // ── Graceful shutdown ────────────────────────────────────────
  if (!serverless) app.enableShutdownHooks();

  await app.listen(port, process.env.LOCAL_ONLY === 'true' ? '127.0.0.1' : '0.0.0.0');

  if (nodeEnv !== 'production') {
    logger.log(`🚀 ApplyOne Backend → http://localhost:${port}`);
    logger.log(`📦 API Base       → http://localhost:${port}/api/v1`);
    logger.log(`🏥 Health         → http://localhost:${port}/health`);
  } else {
    logger.log(`Backend started on port ${port}`);
  }
  logger.log(`Environment: ${nodeEnv}`);
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  logger.error(
    'Failed to start server',
    isServerlessRuntime() ? 'Check configured server-side services and deployment logs.' :
      error instanceof Error ? error.stack : String(error),
  );
  process.exit(1);
});
