import { Module } from '@nestjs/common';
import { BadgesService } from './badges.service.js';
import { RatingsController } from './ratings.controller.js';
import { RatingsService } from './ratings.service.js';

@Module({
  controllers: [RatingsController],
  providers: [RatingsService, BadgesService],
  exports: [BadgesService],
})
export class RatingsModule {}