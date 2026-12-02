import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { BuyHoursDto } from './dto/buy-hours.dto.js';
import { ListPaymentsDto } from './dto/list-payments.dto.js';
import { PaymentsService } from './payments.service.js';

const PAY_LIMIT = { default: { limit: 10, ttl: 60_000 } };

@Roles('USER')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('prices')
  prices() {
    return this.payments.prices();
  }

  @Throttle(PAY_LIMIT)
  @HttpCode(200)
  @Post('premium')
  premium(@CurrentUser('id') userId: number) {
    return this.payments.buyPremium(userId);
  }

  @Throttle(PAY_LIMIT)
  @HttpCode(200)
  @Post('hours')
  hours(@CurrentUser('id') userId: number, @Body() dto: BuyHoursDto) {
    return this.payments.buyHours(userId, dto);
  }

  @Get('me')
  mine(@CurrentUser('id') userId: number, @Query() q: ListPaymentsDto) {
    return this.payments.listMine(userId, q);
  }
}