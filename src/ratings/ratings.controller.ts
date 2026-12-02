import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { ListRatingsDto } from './dto/list-ratings.dto.js';
import { RatingsService } from './ratings.service.js';

@Roles('USER')
@Controller('ratings')
export class RatingsController {
  constructor(private readonly ratings: RatingsService) {}

  @Post()
  create(@CurrentUser('id') userId: number, @Body() dto: CreateRatingDto) {
    return this.ratings.create(userId, dto);
  }

  @Get('agreement/:agreementId')
  forAgreement(
    @CurrentUser('id') userId: number,
    @Param('agreementId', ParseIntPipe) agreementId: number,
  ) {
    return this.ratings.forAgreement(userId, agreementId);
  }

  @Get('user/:userId')
  forUser(
    @Param('userId', ParseIntPipe) userId: number,
    @Query() q: ListRatingsDto,
  ) {
    return this.ratings.listForUser(userId, q);
  }
}