import { Module } from '@nestjs/common';
import { RatingsModule } from '../ratings/ratings.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [RatingsModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}