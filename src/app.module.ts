import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { RolesGuard } from './common/guards/roles.guard.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { SkillsModule } from './skills/skills.module.js';
import { UsersModule } from './users/users.module.js';
import { MatchingModule } from './matching/matching.module.js';
import { RequestsModule } from './requests/requests.module.js';
import { HoursModule } from './hours/hours.module.js';
import { AgreementsModule } from './agreements/agreements.module.js';
import { DisputesModule } from './disputes/disputes.module.js';
import { RatingsModule } from './ratings/ratings.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { CompaniesModule } from './companies/companies.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { AdminModule } from './admin/admin.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (env: Record<string, unknown>) => {
        const required = [
          'DATABASE_URL',
          'JWT_ACCESS_SECRET',
          'JWT_REFRESH_SECRET',
        ];
        const missing = required.filter((k) => !env[k]);
        if (missing.length) {
          throw new Error(
            `Missing environment variables: ${missing.join(', ')}`,
          );
        }
        if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
          throw new Error(
            'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ',
          );
        }
        return env;
      },
    }),
    CacheModule.register({ isGlobal: true, ttl: 60_000, max: 500 }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    ScheduleModule.forRoot(),
    PrismaModule,
    SettingsModule,
    AuthModule,
    CategoriesModule,
    SkillsModule,
    UsersModule,

    MatchingModule,

    RequestsModule,

    HoursModule,
    AgreementsModule,

    DisputesModule,

    RatingsModule,

    PaymentsModule,

    CompaniesModule,

    TasksModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
