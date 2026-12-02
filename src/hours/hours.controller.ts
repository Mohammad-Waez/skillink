import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { PaginationDto } from '../common/dto/pagination.dto.js';
import { HoursService } from './hours.service.js';

@Roles('USER')
@Controller('hours')
export class HoursController {
  constructor(private readonly hours: HoursService) {}

  @Get('me')
  summary(@CurrentUser('id') userId: number) {
    return this.hours.summary(userId);
  }

  @Get('transactions')
  transactions(@CurrentUser('id') userId: number, @Query() q: PaginationDto) {
    return this.hours.transactions(userId, q.page, q.limit);
  }
}