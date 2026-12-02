import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ResponseInterceptor } from './common/interceptors/response.interceptor.js';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      // الواجهة الأمامية تعرض صور /uploads من أصل مختلف
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.useStaticAssets(join(process.cwd(), 'uploads'), { prefix: '/uploads' });
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') ?? true,
    credentials: true,
  });
  app.enableShutdownHooks();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());

  // ---------- Swagger ----------
  const config = new DocumentBuilder()
    .setTitle('Skillink API')
    .setDescription(
      'Skill exchange platform: hours instead of money. Whole hours only. ' +
        'Use /auth/login, then press Authorize and paste the access token.',
    )
    .setVersion('1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      'bearer',
    )
    .addSecurityRequirements('bearer')
    .build();

  const document = SwaggerModule.createDocument(app, config);

  // تصنيف تلقائي حسب أول جزء من المسار: /api/auth/... → auth، /api/admin/users → admin/users
  for (const [path, item] of Object.entries(document.paths)) {
    const seg = path.split('/').filter(Boolean); // ['api','auth','login']
    const tag = seg[1] === 'admin' ? `admin/${seg[2] ?? ''}` : (seg[1] ?? 'root');
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (op) op.tags = [tag];
    }
  }

  SwaggerModule.setup('docs', app, document, {
    useGlobalPrefix: true,
    swaggerOptions: { persistAuthorization: true },
  });

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();